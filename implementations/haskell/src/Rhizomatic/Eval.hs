{-# LANGUAGE OverloadedStrings #-}

-- | The L2 evaluator (SPEC-2 §4, §5) and the canonical result encodings.
--
-- Evaluation is a pure function of (term, delta set, registry, optional
-- @now@). Predicates are lowered once per operator application — holes bound,
-- the root variable substituted, @inView@ and @aliased@ reduced to constant
-- sets (SPEC-2 §3.1, SPEC-9 §4.1) — and the lowered form is then tested one
-- delta at a time.
module Rhizomatic.Eval
  ( Delta (..),
    DSet,
    mkDSet,
    dsetMap,
    dsetRestrict,
    dsetWithout,
    HView (..),
    HVEntry (..),
    Expansion (..),
    HyperSchema (..),
    Registry,
    emptyRegistry,
    buildRegistry,
    Result (..),
    EvalOpts (..),
    defaultOpts,
    evalTerm,
    evalTermAt,
    resultToCbor,
    hviewToCbor,
    aliasedClosure,
    relationSignature,
    negatedSet,
    lookupSchema,
    lookupReading,
    dynamicAnchors,
  )
where

import Control.Monad (foldM, when)
import Data.List (sortOn)
import qualified Data.Map.Strict as M
import Data.Maybe (isJust, mapMaybe)
import qualified Data.Set as S
import qualified Data.Text as T
import Rhizomatic.Cbor (Item (..), encode)
import Rhizomatic.Delta (Claims (..), Pointer (..), Target (..))
import Rhizomatic.HView
import Rhizomatic.Resolve (PredFn, View (..), refuseAliasedReading, resolveHView, viewToCbor)
import Rhizomatic.Term

-- Data ----------------------------------------------------------------------------

data HyperSchema = HyperSchema {hsName :: T.Text, hsAlg :: Double, hsBody :: Term} deriving (Eq, Show)

-- | The registry: HyperSchemas and readings by name and by content address.
-- The constructor is not exported: 'buildRegistry' (which refuses unknown
-- refs and cycles) and 'emptyRegistry' are the only ways to make one.
data Registry = Registry
  { rgSchemas :: M.Map T.Text HyperSchema, -- by name
    rgSchemasByHash :: M.Map T.Text HyperSchema, -- by termHash(body)
    rgReadings :: M.Map T.Text Schema, -- by name
    rgReadingsByHash :: M.Map T.Text Schema -- by schemaHash
  }

emptyRegistry :: Registry
emptyRegistry = Registry M.empty M.empty M.empty M.empty

-- | Build a registry: reject duplicate names, unresolved refs (gather and
-- reading) and reference cycles (SPEC-2 §4.8, SPEC-3 §3).
buildRegistry :: [HyperSchema] -> [(T.Text, Schema)] -> Either String Registry
buildRegistry hss rds = do
  let names = map hsName hss
  when (length names /= S.size (S.fromList names)) (Left "registry: duplicate schema name")
  let rnames = map fst rds
  when (length rnames /= S.size (S.fromList rnames)) (Left "registry: duplicate reading name")
  let reg =
        Registry
          (M.fromList [(hsName h, h) | h <- hss])
          (M.fromList [(T.pack (termHashHex (hsBody h)), h) | h <- hss])
          (M.fromList rds)
          (M.fromList [(T.pack (schemaHashHex s), s) | (_, s) <- rds])
  -- every ref resolves
  forM_' hss $ \h -> do
    forM_' (gatherRefs (hsBody h)) $ \r -> case lookupSchema reg r of
      Nothing -> Left ("registry: " ++ T.unpack (hsName h) ++ " references an unknown schema " ++ show r)
      Just _ -> Right ()
    forM_' (readingRefs (hsBody h)) $ \r -> case lookupReading reg r of
      Nothing -> Left ("registry: " ++ T.unpack (hsName h) ++ " names an unknown reading " ++ show r)
      Just _ -> Right ()
  -- acyclic
  let visit path h
        | hsName h `elem` path = Left ("registry: reference cycle through " ++ T.unpack (hsName h))
        | otherwise =
            forM_' (gatherRefs (hsBody h)) $ \r -> case lookupSchema reg r of
              Just c -> visit (hsName h : path) c
              Nothing -> Right ()
  forM_' hss (visit [])
  Right reg
  where
    forM_' :: [a] -> (a -> Either String ()) -> Either String ()
    forM_' xs f = mapM_ f xs

lookupSchema :: Registry -> SchemaRef -> Maybe HyperSchema
lookupSchema reg (SRName n) = M.lookup n (rgSchemas reg)
lookupSchema reg (SRPinned h) = M.lookup h (rgSchemasByHash reg)

lookupReading :: Registry -> SchemaRef -> Maybe Schema
lookupReading reg (SRName n) = M.lookup n (rgReadings reg)
lookupReading reg (SRPinned h) = M.lookup h (rgReadingsByHash reg)

-- | Every gather reference in a term (expand and fix schema refs).
gatherRefs :: Term -> [SchemaRef]
gatherRefs t = case t of
  TInput -> []
  TSelect p i -> predRefs p ++ gatherRefs i
  TUnion l r -> gatherRefs l ++ gatherRefs r
  TIntersect l r -> gatherRefs l ++ gatherRefs r
  TMask m i -> (case m of MTrust p -> predRefs p; _ -> []) ++ gatherRefs i
  TGroup _ i -> gatherRefs i
  TPrune _ i -> gatherRefs i
  TExpand _ s _ i -> s : gatherRefs i
  TFix s _ _ -> [s]
  TResolve _ i -> gatherRefs i
  where
    predRefs p = case p of
      PInView sub _ _ -> gatherRefs sub
      PAnd a b -> predRefs a ++ predRefs b
      POr a b -> predRefs a ++ predRefs b
      PNot a -> predRefs a
      _ -> []

readingRefs :: Term -> [SchemaRef]
readingRefs t = case t of
  TExpand _ _ (Just r) i -> r : readingRefs i
  TExpand _ _ Nothing i -> readingRefs i
  TSelect _ i -> readingRefs i
  TUnion l r -> readingRefs l ++ readingRefs r
  TIntersect l r -> readingRefs l ++ readingRefs r
  TMask _ i -> readingRefs i
  TGroup _ i -> readingRefs i
  TPrune _ i -> readingRefs i
  TResolve _ i -> readingRefs i
  _ -> []

-- Results ---------------------------------------------------------------------------

data Result
  = RDSet DMap
  | RAnnot DMap (S.Set T.Text) -- mask(annotate): members, negated ids
  | RHView HView
  | RView View -- resolve: the View of an HView

data EvalOpts = EvalOpts {eoNow :: Maybe Double, eoRoot :: Maybe T.Text}

defaultOpts :: EvalOpts
defaultOpts = EvalOpts Nothing Nothing

-- | The effective set at @now@ (SPEC-2 §5, SPEC-1 §6).
effectiveAt :: Double -> DMap -> DMap
effectiveAt now = M.filter valid
  where
    valid d =
      let c = dClaims d
       in cValidFrom c <= now && maybe True (now <) (cValidUntil c)

data Env = Env
  { envInput :: DMap, -- the ambient input (already filtered at now)
    envRoot :: Maybe T.Text,
    envHoles :: M.Map T.Text Prim,
    envReg :: Registry
  }

-- | Evaluate a raw term (no validity filter: a raw read, distinct by name).
evalTerm :: Registry -> EvalOpts -> DSet -> Term -> Either String Result
evalTerm reg opts ds t = do
  input <- inputAt opts ds
  eval (Env input (eoRoot opts) M.empty reg) t

-- | The input of a read: raw, or the effective set at a finite @now@
-- (SPEC-2 §5: "`now` is a required, finite, caller-supplied number").
inputAt :: EvalOpts -> DSet -> Either String DMap
inputAt opts ds = case eoNow opts of
  Nothing -> Right (dsetMap ds)
  Just now
    | isNaN now || isInfinite now -> Left ("now must be a finite number, got " ++ show now)
    | otherwise -> Right (effectiveAt now (dsetMap ds))

-- | Evaluate at an explicit @now@.
evalTermAt :: Registry -> Double -> Maybe T.Text -> DSet -> Term -> Either String Result
evalTermAt reg now root = evalTerm reg (EvalOpts (Just now) root)

asDSet :: String -> Result -> Either String DMap
asDSet _ (RDSet d) = Right d
asDSet _ (RAnnot d _) = Right d -- the tag channel is dropped (SPEC-2 §4.3)
asDSet what _ = Left (what ++ ": operand must be DSet-sort")

eval :: Env -> Term -> Either String Result
eval env t = case t of
  TInput -> Right (RDSet (envInput env))
  TSelect p i -> do
    d <- eval env i >>= asDSet "select"
    lp <- lowerPred env p
    Right (RDSet (M.filter (predHolds lp) d))
  TUnion l r -> do
    a <- eval env l >>= asDSet "union"
    b <- eval env r >>= asDSet "union"
    Right (RDSet (M.union a b))
  TIntersect l r -> do
    a <- eval env l >>= asDSet "intersect"
    b <- eval env r >>= asDSet "intersect"
    Right (RDSet (M.intersection a b))
  TMask pol i -> do
    d <- eval env i >>= asDSet "mask"
    negs <- case pol of
      MDrop -> Right (negatedSet (const True) d)
      MAnnotate -> Right (negatedSet (const True) d)
      MTrust p -> do
        lp <- lowerPred env p
        Right (negatedSet (predHolds lp) d)
    Right $ case pol of
      MAnnotate -> RAnnot d negs
      _ -> RDSet (M.filterWithKey (\k _ -> not (S.member k negs)) d)
  TGroup key i -> do
    root <- maybe (Left "group: no ambient root") Right (envRoot env)
    r <- eval env i
    (d, negs) <- case r of
      RDSet d -> Right (d, S.empty)
      RAnnot d n -> Right (d, n)
      _ -> Left "group: operand must be DSet-sort"
    Right (RHView (groupBy key root d negs))
  TPrune keep i -> do
    r <- eval env i
    hv <- case r of
      RHView hv -> Right hv
      _ -> Left "prune: operand must be HView-sort"
    case keep of
      KeepAll -> Right (RHView hv)
      KeepMatch sm -> do
        lm <- lowerStrMatch env sm
        Right (RHView hv {hvProps = M.filterWithKey (\k _ -> strHolds lm k) (hvProps hv)})
  TExpand role sref rref i -> do
    r <- eval env i
    hv <- case r of
      RHView hv -> Right hv
      _ -> Left "expand: operand must be HView-sort"
    lm <- lowerStrMatch env role
    child <- maybe (Left ("expand: unknown schema " ++ show sref)) Right (lookupSchema (envReg env) sref)
    reading <- case rref of
      Nothing -> Right Nothing
      Just rr -> case lookupReading (envReg env) rr of
        Nothing -> Left ("expand: unknown reading " ++ show rr)
        Just sc -> Right (Just (T.pack (schemaHashHex sc), sc))
    props' <- traverse (mapM (expandEntry env lm child reading)) (hvProps hv)
    Right (RHView hv {hvProps = props'})
  TFix sref ent binds -> do
    hs <- maybe (Left ("fix: unknown schema " ++ show sref)) Right (lookupSchema (envReg env) sref)
    let holes = maybe (envHoles env) M.fromList binds
    r <- eval env {envRoot = Just ent, envHoles = holes} (hsBody hs)
    case r of
      RHView _ -> Right r
      _ -> Left "fix: a schema body must be HView-sort"
  TResolve sc i -> do
    refuseAliasedReadings (envReg env) (TResolve sc i)
    r <- eval env i
    hv <- case r of
      RHView hv -> Right hv
      _ -> Left "resolve: operand must be HView-sort"
    v <- resolveHView (predFn env) sc hv
    Right (RView v)

-- | ERRATA-5 R11: check every reading that a resolve applies before it
-- evaluates anything: its own, and the reading of each expand it reaches
-- through the registry. The refusal depends on the term alone.
refuseAliasedReadings :: Registry -> Term -> Either String ()
refuseAliasedReadings reg t0 = () <$ go S.empty t0
  where
    go seen x = case x of
      TInput -> Right seen
      TSelect _ i -> go seen i
      TUnion l r -> go seen l >>= \s -> go s r
      TIntersect l r -> go seen l >>= \s -> go s r
      TMask _ i -> go seen i
      TGroup _ i -> go seen i
      TPrune _ i -> go seen i
      TExpand _ sref rref i -> do
        mapM_ (maybe (Right ()) refuseAliasedReading . lookupReading reg) rref
        s <- go seen i
        body s sref
      TFix sref _ _ -> body seen sref
      TResolve sc i -> refuseAliasedReading sc >> go seen i
    body seen sref
      | S.member key seen = Right seen
      | otherwise = case lookupSchema reg sref of
          Nothing -> Right (S.insert key seen)
          Just hs -> go (S.insert key seen) (hsBody hs)
      where
        key = show sref

-- | SPEC-17 §5: the entities at which evaluating a term runs a schema body
-- (each `fix` entity and each expanded child root), in evaluation order.
-- The ambient root itself is added by the caller.
dynamicAnchors :: Registry -> EvalOpts -> DSet -> Term -> Either String [T.Text]
dynamicAnchors reg opts ds t = do
  input <- inputAt opts ds
  dyn (Env input (eoRoot opts) M.empty reg) t

dyn :: Env -> Term -> Either String [T.Text]
dyn env t = case t of
  TExpand role sref _ i -> do
    below <- dyn env i
    r <- eval env i
    hv <- case r of
      RHView hv -> Right hv
      _ -> Left "expand: operand must be HView-sort"
    lm <- lowerStrMatch env role
    child <- maybe (Left ("expand: unknown schema " ++ show sref)) Right (lookupSchema (envReg env) sref)
    let targets =
          S.toList . S.fromList $
            [ eid
              | es <- M.elems (hvProps hv),
                e <- es,
                Pointer r' (TEntity eid _) <- cPointers (dClaims (heDelta e)),
                strHolds lm r'
            ]
    rest <- concat <$> mapM (\e -> dyn env {envRoot = Just e} (hsBody child)) targets
    Right (below ++ targets ++ rest)
  TFix sref ent binds -> do
    hs <- maybe (Left ("fix: unknown schema " ++ show sref)) Right (lookupSchema (envReg env) sref)
    let holes = maybe (envHoles env) M.fromList binds
    rest <- dyn env {envRoot = Just ent, envHoles = holes} (hsBody hs)
    Right (ent : rest)
  TPrune _ i -> dyn env i
  TResolve _ i -> dyn env i
  _ -> Right []

-- | Policy predicates (byPred) see the HView's root as the root variable.
predFn :: Env -> PredFn
predFn env root p = do
  lp <- lowerPred env {envRoot = Just root} p
  Right (predHolds lp)

-- Negation (SPEC-2 §4.3) ------------------------------------------------------------

-- | The ids of the deltas in @d@ negated within @d@, counting only negators
-- that pass @trusted@. Each candidate is walked fresh (GUESSES G4).
negatedSet :: (Delta -> Bool) -> DMap -> S.Set T.Text
negatedSet trusted d = S.fromList [k | k <- M.keys d, isNeg S.empty k]
  where
    -- negators of each target id, trusted ones only
    negIndex :: M.Map T.Text [T.Text]
    negIndex =
      M.fromListWith
        (++)
        [ (tgt, [dId n])
          | n <- M.elems d,
            trusted n,
            Pointer "negates" (TDeltaRef tgt _) <- cPointers (dClaims n)
        ]
    isNeg inProgress k
      | S.member k inProgress = False
      | otherwise =
          let ip = S.insert k inProgress
           in any (not . isNeg ip) (M.findWithDefault [] k negIndex)

-- Group (SPEC-2 §4.4) ---------------------------------------------------------------

groupBy :: GroupKey -> T.Text -> DMap -> S.Set T.Text -> HView
groupBy key root d negs =
  HView root (M.map (sortOn (dId . heDelta)) (M.fromListWith (flip (++)) filings))
  where
    filings =
      [ (k, [HVEntry delta (S.member (dId delta) negs) M.empty])
        | delta <- M.elems d,
          k <- S.toList (S.fromList (keysOf delta))
      ]
    keysOf delta =
      [ k
        | Pointer role (TEntity eid ctx) <- cPointers (dClaims delta),
          eid == root,
          Just k <- [case key of GKContext -> ctx; GKRole -> Just role]
      ]

-- Expand (SPEC-2 §4.5) --------------------------------------------------------------

expandEntry :: Env -> LStr -> HyperSchema -> Maybe (T.Text, Schema) -> HVEntry -> Either String HVEntry
expandEntry env lm child reading e = do
  let ptrs = zip [0 :: Int ..] (cPointers (dClaims (heDelta e)))
  exps <-
    foldM
      ( \acc (ix, Pointer role tgt) -> case tgt of
          TEntity eid _
            | strHolds lm role -> do
                r <- eval env {envRoot = Just eid} (hsBody child)
                hv <- case r of
                  RHView hv -> Right hv
                  _ -> Left "expand: a child body must be HView-sort"
                let prevReading = M.lookup ix acc >>= exReading
                Right (M.insert ix (Expansion hv (maybe prevReading Just reading)) acc)
          _ -> Right acc
      )
      (heExp e)
      ptrs
  Right e {heExp = exps}

-- Predicates ------------------------------------------------------------------------

-- | A string matcher after lowering (aliased -> its closure).
data LStr = LExact T.Text | LPrefix T.Text | LSet (S.Set T.Text)

strHolds :: LStr -> T.Text -> Bool
strHolds (LExact s) x = s == x
strHolds (LPrefix s) x = s `T.isPrefixOf` x
strHolds (LSet s) x = S.member x s

-- | A lowered PPred: role, entity (Just Nothing: a root variable with no
-- root, which matches nothing), delta, context, primitive flag, value.
data LPP = LPP (Maybe LStr) (Maybe (Maybe T.Text)) (Maybe T.Text) (Maybe LStr) (Maybe Bool) (Maybe LVal)

data LVal = LVCmp Cmp Prim | LVBetween Prim Prim | LVInSet [Prim]

data LPred
  = LTrue
  | LFalse
  | LMatch Field Cmp [Prim] -- one const, or the inSet list
  | LHas LPP
  | LAnd LPred LPred
  | LOr LPred LPred
  | LNot LPred
  | LMember Field (S.Set T.Text)

lowerStrMatch :: Env -> StrMatch -> Either String LStr
lowerStrMatch env sm = case sm of
  SExact s -> Right (LExact s)
  SPrefix s -> Right (LPrefix s)
  SInSet xs -> Right (LSet (S.fromList xs))
  SAliased a -> LSet <$> lowerAliasedClosure env' a
  where
    env' = env

-- | SPEC-9 §4.1 closure of an aliased node against the ambient input.
lowerAliasedClosure :: Env -> Aliased -> Either String (S.Set T.Text)
lowerAliasedClosure env (Aliased name via trust) = do
  lt <- traverse (lowerPred env) trust
  let input = envInput env
      trusted = maybe input (\p -> M.filter (predHolds p) input) lt
      negs = negatedSet (const True) trusted
      survivors = M.filterWithKey (\k _ -> not (S.member k negs)) trusted
      mappings = concatMap aliasMappings (M.elems survivors)
      slotDecls = S.fromList (concatMap slotDeclarations (M.elems survivors))
      mappings' = case via of
        Nothing -> mappings
        Just c -> [(f, s) | (f, s) <- mappings, S.member (s, c) slotDecls]
      slots = S.fromList [s | (f, s) <- mappings', f == name]
  Right (S.insert name (S.fromList [f | (f, s) <- mappings', S.member s slots]))

-- | SPEC-9 §3: a well-formed mapping delta asserts every (fragment, slot)
-- pair of its fragment strings and slot EntityRefs (the cross product).
aliasMappings :: Delta -> [(T.Text, T.Text)]
aliasMappings d =
  [(f, s) | f <- frags, s <- slots]
  where
    ps = cPointers (dClaims d)
    frags = [f | Pointer r (TString f) <- ps, r == vocab "alias.fragment"]
    slots = [s | Pointer r (TEntity s _) <- ps, r == vocab "alias.slot"]

-- | SPEC-9 §2: a slot declaration pairs each slot EntityRef with each
-- concept EntityRef of the same delta.
slotDeclarations :: Delta -> [(T.Text, T.Text)]
slotDeclarations d =
  [(s, c) | s <- slots, c <- concepts]
  where
    ps = cPointers (dClaims d)
    slots = [s | Pointer r (TEntity s _) <- ps, r == vocab "alias.slot"]
    concepts = [c | Pointer r (TEntity c _) <- ps, r == vocab "alias.concept"]

-- | The reserved vocabulary prefix (AGENTS.md: one constant per witness).
vocabPrefix :: T.Text
vocabPrefix = "rhizomatic."

vocab :: T.Text -> T.Text
vocab = (vocabPrefix <>)

-- | The closure of an aliased node over a delta set (SPEC-9 §4.1, "Static
-- and inspectable"): exposed for the conformance vectors.
aliasedClosure :: Registry -> EvalOpts -> DSet -> Aliased -> Either String (S.Set T.Text)
aliasedClosure reg opts ds a = do
  input <- inputAt opts ds
  lowerAliasedClosure (Env input (eoRoot opts) M.empty reg) a

-- | SPEC-9 §5: the relation signature, as canonical CBOR.
relationSignature :: Delta -> Item
relationSignature d =
  Arr (map snd (sortOn fst [(encode it, it) | it <- pairs]))
  where
    pairs =
      [ Arr (TStr role : [TStr c | Just c <- [ctx]])
        | Pointer role (TEntity _ ctx) <- cPointers (dClaims d)
      ]

lowerPred :: Env -> Pred -> Either String LPred
lowerPred env p = case p of
  PTrue -> Right LTrue
  PFalse -> Right LFalse
  PMatch f c k -> do
    xs <- case k of
      KPrim x -> Right [x]
      KSet xs -> Right xs
      KHole h -> (: []) <$> hole h
    Right (LMatch f c xs)
  PHas pp -> LHas <$> lowerPP pp
  PAnd a b -> LAnd <$> lowerPred env a <*> lowerPred env b
  POr a b -> LOr <$> lowerPred env a <*> lowerPred env b
  PNot a -> LNot <$> lowerPred env a
  PInView sub f x -> do
    r <- eval env sub >>= asDSet "inView"
    Right (LMember f (S.fromList (concatMap (extract x) (M.elems r))))
  PActsFor {} -> Left "actsFor: evaluation needs an explicit principal resolver (SPEC-14 §5); none was supplied"
  where
    hole h = maybe (Left ("unbound hole " ++ show h)) Right (M.lookup h (envHoles env))
    lowerPP (PPred r e dl c ip v) = do
      r' <- traverse (lowerStrMatch env) r
      e' <- traverse lowerEnt e
      c' <- traverse (lowerStrMatch env) c
      v' <- traverse lowerVal v
      Right (LPP r' e' dl c' ip v')
    lowerEnt em = case em of
      EMLit s -> Right (Just s)
      EMRoot -> Right (envRoot env)
      EMHole h -> do
        x <- hole h
        case x of
          PStr s -> Right (Just s)
          _ -> Left ("hole " ++ show h ++ " in targetEntity must bind a string")
    lowerVal v = case v of
      VCmp c (VAPrim x) -> Right (LVCmp c x)
      VCmp c (VAHole h) -> LVCmp c <$> hole h
      VBetween a b -> Right (LVBetween a b)
      VInSet xs -> Right (LVInSet xs)
    extract x d = case x of
      XField FAuthor -> [cAuthor (dClaims d)]
      XField FId -> [dId d]
      XField FTimestamp -> []
      XRole role ->
        mapMaybe
          ( \(Pointer r tgt) ->
              if r /= role
                then Nothing
                else case tgt of
                  TEntity eid _ -> Just eid
                  TDeltaRef did _ -> Just did
                  TString s -> Just s
                  _ -> Nothing
          )
          (cPointers (dClaims d))

predHolds :: LPred -> Delta -> Bool
predHolds p d = case p of
  LTrue -> True
  LFalse -> False
  LMatch f c ks -> cmpHolds c (fieldValue f) ks
  LHas pp -> any (pointerHolds pp) (cPointers (dClaims d))
  LAnd a b -> predHolds a d && predHolds b d
  LOr a b -> predHolds a d || predHolds b d
  LNot a -> not (predHolds a d)
  LMember f s -> case f of
    FAuthor -> S.member (cAuthor (dClaims d)) s
    FId -> S.member (dId d) s
    FTimestamp -> False
  where
    fieldValue f = case f of
      FAuthor -> PStr (cAuthor (dClaims d))
      FTimestamp -> PNum (cTimestamp (dClaims d))
      FId -> PStr (dId d)

-- | One comparison against one or more constants (the list form is inSet).
cmpHolds :: Cmp -> Prim -> [Prim] -> Bool
cmpHolds c x ks = case c of
  CInSet -> any (primEq x) ks
  _ -> case ks of
    [k] -> cmp1 c x k
    _ -> False

cmp1 :: Cmp -> Prim -> Prim -> Bool
cmp1 c x k = case c of
  CEq -> primEq x k
  CNeq -> not (primEq x k)
  CLt -> compareCanon x k == LT
  CLte -> compareCanon x k /= GT
  CGt -> compareCanon x k == GT
  CGte -> compareCanon x k /= LT
  CPrefix -> case (x, k) of
    (PStr a, PStr b) -> b `T.isPrefixOf` a
    _ -> False
  CInSet -> primEq x k

pointerHolds :: LPP -> Pointer -> Bool
pointerHolds (LPP r e dl c ip v) (Pointer role tgt) =
  maybe True (`strHolds` role) r
    && maybe True entOk e
    && maybe True deltaOk dl
    && maybe True ctxOk c
    && maybe True (== isPrim) ip
    && maybe True valOk v
  where
    entOk me = case (me, tgt) of
      (Just want, TEntity eid _) -> eid == want
      _ -> False
    deltaOk want = case tgt of
      TDeltaRef did _ -> did == want
      _ -> False
    ctxOk m = case tgt of
      TEntity _ (Just ctx) -> strHolds m ctx
      TDeltaRef _ (Just ctx) -> strHolds m ctx
      _ -> False
    prim = case tgt of
      TString s -> Just (PStr s)
      TNumber n -> Just (PNum n)
      TBool b -> Just (PBool b)
      _ -> Nothing
    isPrim = isJust prim
    valOk vm = case prim of
      Nothing -> False
      Just x -> case vm of
        LVCmp cc k -> cmp1 cc x k
        LVBetween lo hi -> compareCanon lo x /= GT && compareCanon x hi /= GT
        LVInSet ks -> any (primEq x) ks

-- Canonical encodings (SPEC-2 §5) ------------------------------------------------------

resultToCbor :: Result -> Item
resultToCbor r = case r of
  RDSet d -> Arr (map TStr (M.keys d))
  RAnnot d n -> Map [("ids", Arr (map TStr (M.keys d))), ("negated", Arr (map TStr (S.toAscList n)))]
  RHView hv -> hviewToCbor hv
  RView v -> viewToCbor v
