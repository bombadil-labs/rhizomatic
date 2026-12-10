{-# LANGUAGE OverloadedStrings #-}

-- | The term, predicate and Schema syntax (SPEC-2 §9, SPEC-5 §7, SPEC-9 §4,
-- SPEC-14 §5): the AST, the fail-closed JSON parser with structured
-- diagnostics (SPEC-2 §8: kind + RFC 6901 path), and the normalized JSON
-- serializer whose CBOR is the term's content address (SPEC-2 §7).
--
-- Every object node is a closed record: the known-key list is a required
-- argument of 'closedObj', so no node can be left lax by accident. The two
-- open nodes (fix.bindings, Schema.props) are parsed by their own code.
module Rhizomatic.Term
  ( Prim (..),
    Field (..),
    Cmp (..),
    Const (..),
    StrMatch (..),
    Aliased (..),
    EntityM (..),
    ValArg (..),
    ValMatch (..),
    PPred (..),
    Extract (..),
    Pred (..),
    MaskPolicy (..),
    GroupKey (..),
    PruneKeep (..),
    SchemaRef (..),
    Term (..),
    Schema (..),
    Policy (..),
    Order (..),
    Dir (..),
    MergeFn (..),
    ErrKind (..),
    ParseError (..),
    renderPath,
    parseTerm,
    parsePred,
    parseSchema,
    termToJson,
    schemaToJson,
    jsonToCbor,
    termHashHex,
    schemaHashHex,
    primToJson,
    compareCanon,
    primEq,
  )
where

import Control.Monad (forM, unless, when)
import qualified Data.ByteString as B
import Data.List (sortOn)
import qualified Data.Text as T
import Rhizomatic.Blake3 (blake3)
import Rhizomatic.Cbor (Item (..), encode)
import Rhizomatic.Hex (encodeHex)
import Rhizomatic.Json (JValue (..))

-- AST -------------------------------------------------------------------------

data Prim = PBool Bool | PNum Double | PStr T.Text deriving (Eq, Show)

data Field = FAuthor | FTimestamp | FId deriving (Eq, Show)

data Cmp = CEq | CNeq | CLt | CLte | CGt | CGte | CPrefix | CInSet deriving (Eq, Show)

data Const = KPrim Prim | KHole T.Text | KSet [Prim] deriving (Eq, Show)

data Aliased = Aliased {alName :: T.Text, alVia :: Maybe T.Text, alTrust :: Maybe Pred} deriving (Eq, Show)

data StrMatch = SExact T.Text | SPrefix T.Text | SInSet [T.Text] | SAliased Aliased deriving (Eq, Show)

data EntityM = EMLit T.Text | EMRoot | EMHole T.Text deriving (Eq, Show)

data ValArg = VAPrim Prim | VAHole T.Text deriving (Eq, Show)

data ValMatch = VCmp Cmp ValArg | VBetween Prim Prim | VInSet [Prim] deriving (Eq, Show)

data PPred = PPred
  { ppRole :: Maybe StrMatch,
    ppTargetEntity :: Maybe EntityM,
    ppTargetDelta :: Maybe T.Text,
    ppContext :: Maybe StrMatch,
    ppIsPrim :: Maybe Bool,
    ppValue :: Maybe ValMatch
  }
  deriving (Eq, Show)

data Extract = XField Field | XRole T.Text deriving (Eq, Show)

data Pred
  = PTrue
  | PFalse
  | PMatch Field Cmp Const
  | PHas PPred
  | PAnd Pred Pred
  | POr Pred Pred
  | PNot Pred
  | PInView Term Field Extract
  | PActsFor T.Text T.Text T.Text -- root, policy kind, scope
  deriving (Eq, Show)

data MaskPolicy = MDrop | MAnnotate | MTrust Pred deriving (Eq, Show)

data GroupKey = GKContext | GKRole deriving (Eq, Show)

data PruneKeep = KeepAll | KeepMatch StrMatch deriving (Eq, Show)

data SchemaRef = SRName T.Text | SRPinned T.Text deriving (Eq, Show)

data Term
  = TInput
  | TSelect Pred Term
  | TUnion Term Term
  | TIntersect Term Term
  | TMask MaskPolicy Term
  | TGroup GroupKey Term
  | TPrune PruneKeep Term
  | TExpand StrMatch SchemaRef (Maybe SchemaRef) Term
  | TFix SchemaRef T.Text (Maybe [(T.Text, Prim)])
  | TResolve Schema Term
  deriving (Eq, Show)

-- | A resolution Schema. 'scPropsGiven' records whether @props@ was authored,
-- so serialization keeps the authored form (GUESSES G18).
data Schema = Schema {scProps :: [(T.Text, Policy)], scDefault :: Policy, scPropsGiven :: Bool} deriving (Eq, Show)

data Dir = Desc | Asc deriving (Eq, Show)

data Order
  = OByTimestamp Dir
  | OByValidFrom Dir
  | OByAuthorRank [T.Text]
  | OByPred Pred Order
  | OChain [Order]
  | OLexById
  deriving (Eq, Show)

data MergeFn = MMax | MMin | MSum | MCount | MAnd | MOr | MConcatSorted deriving (Eq, Show)

data Policy
  = PoPick Order
  | PoAll Order Bool -- distinct
  | PoMerge MergeFn
  | PoConflicts Order
  | PoAbsentAs Prim Policy
  deriving (Eq, Show)

-- | The one total order of SPEC-2 §3: type rank (bool < number < string),
-- then value; strings by code point, which is the bytewise UTF-8 order.
compareCanon :: Prim -> Prim -> Ordering
compareCanon a b = case (a, b) of
  (PBool x, PBool y) -> compare x y
  (PNum x, PNum y) -> compare x y
  (PStr x, PStr y) -> compare x y
  _ -> compare (rank a) (rank b)
  where
    rank :: Prim -> Int
    rank p = case p of
      PBool _ -> 0
      PNum _ -> 1
      PStr _ -> 2

-- | Canonical equality: cross-type is always false.
primEq :: Prim -> Prim -> Bool
primEq a b = compareCanon a b == EQ

-- Diagnostics -------------------------------------------------------------------

data ErrKind = UnknownOp | UnknownKey | InvalidShape deriving (Eq, Show)

-- | A parse failure: kind, path segments (root first), human message.
data ParseError = ParseError {peKind :: ErrKind, pePath :: [T.Text], peMsg :: String} deriving (Eq, Show)

-- | RFC 6901 JSON Pointer: "~" -> "~0", "/" -> "~1".
renderPath :: [T.Text] -> T.Text
renderPath = T.concat . map (\s -> "/" <> T.replace "/" "~1" (T.replace "~" "~0" s))

type PR a = Either ParseError a

-- Paths are carried reversed while parsing.
type Path = [T.Text]

shape :: Path -> String -> PR a
shape p msg = Left (ParseError InvalidShape (reverse p) msg)

unknownKey :: Path -> T.Text -> String -> PR a
unknownKey p k msg = Left (ParseError UnknownKey (reverse (k : p)) msg)

-- | Where a predicate sits decides which forms it may use (SPEC-2 §3.1, §9;
-- SPEC-9 §4.1).
data Ctx = Ctx
  { cxInView :: Bool, -- inView admitted here
    cxHoles :: Bool, -- hole leaves admitted here
    cxAliased :: Bool -- aliased StrMatch admitted here
  }

topCtx :: Ctx
topCtx = Ctx True True True

-- | A closed record: every key must be in @allowed@.
closedObj :: Path -> [T.Text] -> JValue -> PR [(T.Text, JValue)]
closedObj p allowed v = case v of
  JObj fields -> do
    case [k | (k, _) <- fields, k `notElem` allowed] of
      [] -> Right fields
      (k : _) -> unknownKey p k ("unknown key " ++ show k ++ "; this node takes " ++ show allowed ++ " (a newer vocabulary may have written it)")
  _ -> shape p "expected an object"

-- | A one-of node: exactly one of @arms@, no other keys.
oneOf :: Path -> [T.Text] -> [(T.Text, JValue)] -> PR (T.Text, JValue)
oneOf p arms fields = do
  case [k | (k, _) <- fields, k `notElem` arms] of
    (k : _) -> unknownKey p k ("unknown key " ++ show k ++ "; expected one of " ++ show arms)
    [] -> Right ()
  case [(k, x) | (k, x) <- fields, k `elem` arms] of
    [one] -> Right one
    [] -> shape p ("expected one of " ++ show arms)
    _ -> shape p "ambiguous: more than one arm present"

req :: Path -> T.Text -> [(T.Text, JValue)] -> PR JValue
req p k fields = maybe (shape p ("missing required key " ++ show k)) Right (lookup k fields)

str :: Path -> JValue -> PR T.Text
str _ (JStr s) = Right s
str p _ = shape p "expected a string"

-- Terms -------------------------------------------------------------------------

parseTerm :: JValue -> PR Term
parseTerm = pTerm topCtx []

termOps :: [T.Text]
termOps = ["select", "union", "intersect", "mask", "group", "prune", "expand", "fix", "resolve"]

pTerm :: Ctx -> Path -> JValue -> PR Term
pTerm _ _ (JStr "input") = Right TInput
pTerm cx p v@(JObj fields) = case lookup "op" fields of
  Nothing -> Left (ParseError UnknownOp (reverse ("op" : p)) "a term object needs an \"op\"")
  Just (JStr op)
    | op == "difference" ->
        Left (ParseError UnknownOp (reverse ("op" : p)) "unknown operator \"difference\": it was removed (issue #202); write select with {\"and\": [p, {\"not\": q}]}")
    | op `notElem` termOps ->
        Left (ParseError UnknownOp (reverse ("op" : p)) ("unknown operator " ++ show op ++ " — this term may come from a newer witness"))
    | otherwise -> pOp cx p op v
  Just _ -> Left (ParseError UnknownOp (reverse ("op" : p)) "\"op\" must be a string")
pTerm _ p _ = shape p "a term is \"input\" or an operator object"

sub :: Ctx -> Path -> T.Text -> [(T.Text, JValue)] -> PR Term
sub cx p k fields = req p k fields >>= pTerm cx (k : p)

pOp :: Ctx -> Path -> T.Text -> JValue -> PR Term
pOp cx p op v = case op of
  "select" -> do
    f <- closedObj p ["op", "pred", "in"] v
    pr <- req p "pred" f >>= pPred cx ("pred" : p)
    TSelect pr <$> sub cx p "in" f
  "union" -> do
    f <- closedObj p ["op", "left", "right"] v
    TUnion <$> sub cx p "left" f <*> sub cx p "right" f
  "intersect" -> do
    f <- closedObj p ["op", "left", "right"] v
    TIntersect <$> sub cx p "left" f <*> sub cx p "right" f
  "mask" -> do
    f <- closedObj p ["op", "policy", "in"] v
    pol <- req p "policy" f >>= pMaskPolicy cx ("policy" : p)
    TMask pol <$> sub cx p "in" f
  "group" -> do
    f <- closedObj p ["op", "key", "in"] v
    k <- req p "key" f >>= pGroupKey ("key" : p)
    TGroup k <$> sub cx p "in" f
  "prune" -> do
    f <- closedObj p ["op", "keep", "in"] v
    keep <- case lookup "keep" f of
      Just (JStr "all") -> Right KeepAll
      Just j -> KeepMatch <$> pStrMatch cx ("keep" : p) j
      Nothing -> shape p "prune needs \"keep\""
    TPrune keep <$> sub cx p "in" f
  "expand" -> do
    f <- closedObj p ["op", "role", "schema", "reading", "in"] v
    role <- req p "role" f >>= pStrMatch cx ("role" : p)
    sref <- req p "schema" f >>= pSchemaRef ("schema" : p)
    rref <- traverse (pSchemaRef ("reading" : p)) (lookup "reading" f)
    TExpand role sref rref <$> sub cx p "in" f
  "fix" -> do
    f <- closedObj p ["op", "schema", "entity", "bindings"] v
    sref <- req p "schema" f >>= pSchemaRef ("schema" : p)
    ent <- req p "entity" f >>= str ("entity" : p)
    binds <- traverse (pBindings ("bindings" : p)) (lookup "bindings" f)
    Right (TFix sref ent binds)
  "resolve" -> do
    f <- closedObj p ["op", "schema", "in"] v
    sc <- req p "schema" f >>= pSchema ("schema" : p)
    TResolve sc <$> sub cx p "in" f
  _ -> Left (ParseError UnknownOp (reverse ("op" : p)) ("unknown operator " ++ show op))

pBindings :: Path -> JValue -> PR [(T.Text, Prim)]
pBindings p (JObj fields) = forM fields $ \(k, x) -> do
  pr <- pPrim (k : p) x
  Right (k, pr)
pBindings p _ = shape p "bindings must be an object of primitives"

pMaskPolicy :: Ctx -> Path -> JValue -> PR MaskPolicy
pMaskPolicy _ _ (JStr "drop") = Right MDrop
pMaskPolicy _ _ (JStr "annotate") = Right MAnnotate
pMaskPolicy _ p (JStr s) = shape p ("unknown mask policy " ++ show s)
pMaskPolicy cx p v = do
  f <- closedObj p ["trust"] v
  MTrust <$> (req p "trust" f >>= pPred cx ("trust" : p))

pGroupKey :: Path -> JValue -> PR GroupKey
pGroupKey _ (JStr "byTargetContext") = Right GKContext
pGroupKey _ (JStr "byRole") = Right GKRole
pGroupKey p (JStr s) = shape p ("unknown group key " ++ show s ++ "; a group key is \"byTargetContext\" or \"byRole\"")
pGroupKey p (JObj fields)
  | Just _ <- lookup "const" fields =
      unknownKey p "const" "the group key const was removed (issue #202); a group key is \"byTargetContext\" or \"byRole\""
  | otherwise = closedObj p [] (JObj fields) >> shape p "a group key is \"byTargetContext\" or \"byRole\""
pGroupKey p _ = shape p "a group key is \"byTargetContext\" or \"byRole\""

pSchemaRef :: Path -> JValue -> PR SchemaRef
pSchemaRef _ (JStr s) = Right (SRName s)
pSchemaRef p v = do
  f <- closedObj p ["pinned"] v
  SRPinned <$> (req p "pinned" f >>= str ("pinned" : p))

-- Predicates ----------------------------------------------------------------------

parsePred :: JValue -> PR Pred
parsePred = pPred topCtx []

predArms :: [T.Text]
predArms = ["match", "hasPointer", "and", "or", "not", "inView", "actsFor"]

pPred :: Ctx -> Path -> JValue -> PR Pred
pPred _ _ (JStr "true") = Right PTrue
pPred _ _ (JStr "false") = Right PFalse
pPred cx p (JObj fields) = do
  (arm, x) <- oneOf p predArms fields
  let q = arm : p
  case arm of
    "match" -> pMatch cx q x
    "hasPointer" -> PHas <$> pPPred cx q x
    "and" -> uncurry PAnd <$> pair q x
    "or" -> uncurry POr <$> pair q x
    "not" -> PNot <$> pPred cx q x
    "inView" -> pInView cx q x
    "actsFor" -> pActsFor q x
    _ -> shape p "unreachable"
  where
    pair q (JArr [a, b]) = (,) <$> pPred cx ("0" : q) a <*> pPred cx ("1" : q) b
    pair q _ = shape q "and/or take exactly two operands"
pPred _ p _ = shape p "a predicate is \"true\", \"false\" or a one-arm object"

pField :: Path -> JValue -> PR Field
pField _ (JStr "author") = Right FAuthor
pField _ (JStr "timestamp") = Right FTimestamp
pField _ (JStr "id") = Right FId
pField p _ = shape p "field is \"author\", \"timestamp\" or \"id\""

pCmp :: Path -> JValue -> PR Cmp
pCmp p v = case v of
  JStr "eq" -> Right CEq
  JStr "neq" -> Right CNeq
  JStr "lt" -> Right CLt
  JStr "lte" -> Right CLte
  JStr "gt" -> Right CGt
  JStr "gte" -> Right CGte
  JStr "prefix" -> Right CPrefix
  JStr "inSet" -> Right CInSet
  _ -> shape p "unknown cmp"

pMatch :: Ctx -> Path -> JValue -> PR Pred
pMatch cx p v = do
  f <- closedObj p ["field", "cmp", "const"] v
  fld <- req p "field" f >>= pField ("field" : p)
  c <- req p "cmp" f >>= pCmp ("cmp" : p)
  k <- req p "const" f
  let kp = "const" : p
  konst <- case (c, k) of
    (CInSet, JArr xs) -> KSet <$> mapM (\(i, x) -> pPrim (T.pack (show i) : kp) x) (zip [0 :: Int ..] xs)
    (CInSet, _) -> shape kp "cmp inSet takes an array const"
    (_, JArr _) -> shape kp "an array const needs cmp inSet"
    (_, JObj _) -> KHole <$> pHole cx kp k
    _ -> KPrim <$> pPrim kp k
  case (c, konst) of
    (CPrefix, KPrim (PStr _)) -> Right ()
    (CPrefix, KHole _) -> Right ()
    (CPrefix, _) -> shape kp "prefix takes a string operand"
    _ -> Right ()
  Right (PMatch fld c konst)

pHole :: Ctx -> Path -> JValue -> PR T.Text
pHole cx p v = do
  f <- closedObj p ["hole"] v
  unless (cxHoles cx) (shape p "a hole is not admitted here")
  req p "hole" f >>= str ("hole" : p)

pPrim :: Path -> JValue -> PR Prim
pPrim _ (JStr s) = Right (PStr s)
pPrim _ (JNum n) = Right (PNum n)
pPrim _ (JBool b) = Right (PBool b)
pPrim p _ = shape p "expected a primitive (string, number or boolean)"

pPPred :: Ctx -> Path -> JValue -> PR PPred
pPPred cx p v = do
  f <- closedObj p ["role", "targetEntity", "targetDelta", "context", "targetIsPrimitive", "targetValue"] v
  when (null f) (shape p "an empty hasPointer matches every pointer and is rejected")
  role <- traverse (pStrMatch cx ("role" : p)) (lookup "role" f)
  ent <- traverse (pEntityM cx ("targetEntity" : p)) (lookup "targetEntity" f)
  dlt <- traverse (str ("targetDelta" : p)) (lookup "targetDelta" f)
  ctx <- traverse (pStrMatch cx ("context" : p)) (lookup "context" f)
  isP <- traverse (\x -> case x of JBool b -> Right b; _ -> shape ("targetIsPrimitive" : p) "expected a boolean") (lookup "targetIsPrimitive" f)
  val <- traverse (pValMatch cx ("targetValue" : p)) (lookup "targetValue" f)
  Right (PPred role ent dlt ctx isP val)

pEntityM :: Ctx -> Path -> JValue -> PR EntityM
pEntityM _ _ (JStr s) = Right (EMLit s)
pEntityM cx p (JObj fields) = do
  (arm, x) <- oneOf p ["var", "hole"] fields
  case arm of
    "var" -> case x of
      JStr "root" -> Right EMRoot
      _ -> shape ("var" : p) "the only variable is \"root\""
    _ -> EMHole <$> pHole cx p (JObj fields)
pEntityM _ p _ = shape p "targetEntity is a string, {\"var\":\"root\"} or a hole"

pStrMatch :: Ctx -> Path -> JValue -> PR StrMatch
pStrMatch cx p (JObj fields) = do
  (arm, x) <- oneOf p ["exact", "prefix", "inSet", "aliased"] fields
  let q = arm : p
  case arm of
    "exact" -> SExact <$> str q x
    "prefix" -> SPrefix <$> str q x
    "inSet" -> case x of
      JArr xs -> SInSet <$> mapM (\(i, y) -> str (T.pack (show i) : q) y) (zip [0 :: Int ..] xs)
      _ -> shape q "inSet takes an array of strings"
    _ -> do
      unless (cxAliased cx) (shape q "aliased is not admitted inside an aliased trust predicate")
      SAliased <$> pAliased q x
pStrMatch _ p _ = shape p "a StrMatch is a one-arm object"

pAliased :: Path -> JValue -> PR Aliased
pAliased p v = do
  f <- closedObj p ["name", "via", "trust"] v
  name <- req p "name" f >>= str ("name" : p)
  via <- traverse (str ("via" : p)) (lookup "via" f)
  -- SPEC-9 §4.1: no holes, no nested aliased, no inView inside the trust predicate.
  trust <- traverse (pPred (Ctx False False False) ("trust" : p)) (lookup "trust" f)
  Right (Aliased name via trust)

pValMatch :: Ctx -> Path -> JValue -> PR ValMatch
pValMatch cx p (JObj fields) = do
  (arm, x) <- oneOf p ["vcmp", "between", "inSet"] fields
  let q = arm : p
  case arm of
    "vcmp" -> do
      f <- closedObj q ["cmp", "value"] x
      c <- req q "cmp" f >>= pCmp ("cmp" : q)
      when (c == CInSet) (shape ("cmp" : q) "vcmp takes a single value; use the inSet arm")
      valJ <- req q "value" f
      val <- case valJ of
        JObj _ -> VAHole <$> pHole cx ("value" : q) valJ
        _ -> VAPrim <$> pPrim ("value" : q) valJ
      case (c, val) of
        (CPrefix, VAPrim (PStr _)) -> Right ()
        (CPrefix, VAHole _) -> Right ()
        (CPrefix, _) -> shape ("value" : q) "prefix takes a string operand"
        _ -> Right ()
      Right (VCmp c val)
    "between" -> case x of
      JArr [a, b] -> VBetween <$> pPrim ("0" : q) a <*> pPrim ("1" : q) b
      _ -> shape q "between takes exactly two primitives"
    _ -> case x of
      JArr xs -> VInSet <$> mapM (\(i, y) -> pPrim (T.pack (show i) : q) y) (zip [0 :: Int ..] xs)
      _ -> shape q "inSet takes an array of primitives"
pValMatch _ p _ = shape p "a ValMatch is a one-arm object"

pInView :: Ctx -> Path -> JValue -> PR Pred
pInView cx p v = do
  unless (cxInView cx) (shape p "inView is not admitted here (stratified at depth 1; closed policy and alias predicates)")
  f <- closedObj p ["term", "field", "extract"] v
  t <- req p "term" f >>= pTerm cx {cxInView = False} ("term" : p)
  unless (reflectiveRoot t) (shape ("term" : p) "inView.term must be input, select, union or mask")
  fld <- req p "field" f >>= pField ("field" : p)
  when (fld == FTimestamp) (shape ("field" : p) "inView.field is author or id")
  ex <- req p "extract" f >>= pExtract ("extract" : p)
  Right (PInView t fld ex)
  where
    reflectiveRoot t = case t of
      TInput -> True
      TSelect _ _ -> True
      TUnion _ _ -> True
      TMask _ _ -> True
      _ -> False

pExtract :: Path -> JValue -> PR Extract
pExtract p (JObj fields) = do
  (arm, x) <- oneOf p ["field", "role"] fields
  case arm of
    "field" -> do
      fld <- pField ("field" : p) x
      when (fld == FTimestamp) (shape ("field" : p) "extract field is author or id")
      Right (XField fld)
    _ -> XRole <$> str ("role" : p) x
pExtract p _ = shape p "extract is {\"field\": ...} or {\"role\": ...}"

pActsFor :: Path -> JValue -> PR Pred
pActsFor p v = do
  f <- closedObj p ["root", "policy"] v
  root <- req p "root" f >>= str ("root" : p)
  pol <- req p "policy" f >>= closedObj ("policy" : p) ["kind", "scope"]
  kind <- req ("policy" : p) "kind" pol >>= str ("kind" : "policy" : p)
  unless (kind `elem` ["exact", "prefix"]) (shape ("kind" : "policy" : p) "actsFor policy kind is exact or prefix")
  scope <- req ("policy" : p) "scope" pol >>= str ("scope" : "policy" : p)
  Right (PActsFor root kind scope)

-- Schemas (SPEC-5 §7) ------------------------------------------------------------------

parseSchema :: JValue -> PR Schema
parseSchema = pSchema []

-- Policy predicates are closed: no inView (SPEC-2 §3.1 "Sites").
policyCtx :: Ctx
policyCtx = Ctx False True True

pSchema :: Path -> JValue -> PR Schema
pSchema p v = do
  f <- closedObj p ["props", "default"] v
  props <- case lookup "props" f of
    Just (JObj ps) -> forM ps $ \(k, x) -> do
      pol <- pPolicy (k : "props" : p) x
      Right (k, pol)
    Just _ -> shape ("props" : p) "props must be an object"
    Nothing -> Right []
  def <- req p "default" f >>= pPolicy ("default" : p)
  Right (Schema props def (isJustK "props" f))
  where
    isJustK k f = maybe False (const True) (lookup k f)

pPolicy :: Path -> JValue -> PR Policy
pPolicy p (JObj fields) = do
  (arm, x) <- oneOf p ["pick", "all", "merge", "conflicts", "absentAs"] fields
  let q = arm : p
  case arm of
    "pick" -> do
      f <- closedObj q ["order"] x
      PoPick <$> (req q "order" f >>= pOrder ("order" : q))
    "all" -> do
      f <- closedObj q ["order", "distinct"] x
      o <- req q "order" f >>= pOrder ("order" : q)
      d <- case lookup "distinct" f of
        Nothing -> Right False
        Just (JBool True) -> Right True
        Just _ -> shape ("distinct" : q) "distinct is the literal true or absent"
      Right (PoAll o d)
    "merge" -> PoMerge <$> pMergeFn q x
    "conflicts" -> do
      f <- closedObj q ["order"] x
      PoConflicts <$> (req q "order" f >>= pOrder ("order" : q))
    _ -> do
      f <- closedObj q ["const", "then"] x
      c <- req q "const" f >>= pPrim ("const" : q)
      PoAbsentAs c <$> (req q "then" f >>= pPolicy ("then" : q))
pPolicy p _ = shape p "a Policy is a one-arm object"

pMergeFn :: Path -> JValue -> PR MergeFn
pMergeFn p v = case v of
  JStr "max" -> Right MMax
  JStr "min" -> Right MMin
  JStr "sum" -> Right MSum
  JStr "count" -> Right MCount
  JStr "and" -> Right MAnd
  JStr "or" -> Right MOr
  JStr "concatSorted" -> Right MConcatSorted
  _ -> shape p "unknown merge function"

pDir :: Path -> JValue -> PR Dir
pDir _ (JStr "desc") = Right Desc
pDir _ (JStr "asc") = Right Asc
pDir p _ = shape p "direction is \"desc\" or \"asc\""

pOrder :: Path -> JValue -> PR Order
pOrder _ (JStr "lexById") = Right OLexById
pOrder p (JStr s) = shape p ("unknown order " ++ show s)
pOrder p (JObj fields) = do
  (arm, x) <- oneOf p ["byTimestamp", "byValidFrom", "byAuthorRank", "byPred", "chain"] fields
  let q = arm : p
  case arm of
    "byTimestamp" -> OByTimestamp <$> pDir q x
    "byValidFrom" -> OByValidFrom <$> pDir q x
    "byAuthorRank" -> case x of
      JArr xs -> OByAuthorRank <$> mapM (\(i, y) -> str (T.pack (show i) : q) y) (zip [0 :: Int ..] xs)
      _ -> shape q "byAuthorRank takes an array of author ids"
    "byPred" -> do
      f <- closedObj q ["pred", "then"] x
      pr <- req q "pred" f >>= pPred policyCtx ("pred" : q)
      OByPred pr <$> (req q "then" f >>= pOrder ("then" : q))
    _ -> case x of
      JArr [] -> shape q "chain must be non-empty"
      JArr xs -> OChain <$> mapM (\(i, y) -> pOrder (T.pack (show i) : q) y) (zip [0 :: Int ..] xs)
      _ -> shape q "chain takes an array of orders"
pOrder p _ = shape p "an Order is \"lexById\" or a one-arm object"

-- Normalized serialization (SPEC-2 §7) ---------------------------------------------------

obj :: [(T.Text, Maybe JValue)] -> JValue
obj kvs = JObj [(k, x) | (k, Just x) <- kvs]

primToJson :: Prim -> JValue
primToJson (PBool b) = JBool b
primToJson (PNum n) = JNum n
primToJson (PStr s) = JStr s

termToJson :: Term -> JValue
termToJson t = case t of
  TInput -> JStr "input"
  TSelect p i -> obj [("op", Just "select"), ("pred", Just (predToJson p)), ("in", Just (termToJson i))]
  TUnion l r -> obj [("op", Just "union"), ("left", Just (termToJson l)), ("right", Just (termToJson r))]
  TIntersect l r -> obj [("op", Just "intersect"), ("left", Just (termToJson l)), ("right", Just (termToJson r))]
  TMask m i -> obj [("op", Just "mask"), ("policy", Just (maskToJson m)), ("in", Just (termToJson i))]
  TGroup k i -> obj [("op", Just "group"), ("key", Just (JStr (case k of GKContext -> "byTargetContext"; GKRole -> "byRole"))), ("in", Just (termToJson i))]
  TPrune k i -> obj [("op", Just "prune"), ("keep", Just (case k of KeepAll -> JStr "all"; KeepMatch s -> strMatchToJson s)), ("in", Just (termToJson i))]
  TExpand r s rd i ->
    obj
      [ ("op", Just "expand"),
        ("role", Just (strMatchToJson r)),
        ("schema", Just (srefToJson s)),
        ("reading", srefToJson <$> rd),
        ("in", Just (termToJson i))
      ]
  TFix s e b ->
    obj
      [ ("op", Just "fix"),
        ("schema", Just (srefToJson s)),
        ("entity", Just (JStr e)),
        ("bindings", (\kvs -> JObj [(k, primToJson x) | (k, x) <- sortOn fst kvs]) <$> b)
      ]
  TResolve sc i -> obj [("op", Just "resolve"), ("schema", Just (schemaToJson sc)), ("in", Just (termToJson i))]

maskToJson :: MaskPolicy -> JValue
maskToJson MDrop = "drop"
maskToJson MAnnotate = "annotate"
maskToJson (MTrust p) = JObj [("trust", predToJson p)]

srefToJson :: SchemaRef -> JValue
srefToJson (SRName n) = JStr n
srefToJson (SRPinned h) = JObj [("pinned", JStr h)]

fieldName :: Field -> T.Text
fieldName FAuthor = "author"
fieldName FTimestamp = "timestamp"
fieldName FId = "id"

cmpName :: Cmp -> T.Text
cmpName c = case c of
  CEq -> "eq"
  CNeq -> "neq"
  CLt -> "lt"
  CLte -> "lte"
  CGt -> "gt"
  CGte -> "gte"
  CPrefix -> "prefix"
  CInSet -> "inSet"

predToJson :: Pred -> JValue
predToJson p = case p of
  PTrue -> "true"
  PFalse -> "false"
  PMatch f c k ->
    JObj
      [ ( "match",
          JObj
            [ ("field", JStr (fieldName f)),
              ("cmp", JStr (cmpName c)),
              ("const", case k of KPrim x -> primToJson x; KHole h -> holeJ h; KSet xs -> JArr (map primToJson xs))
            ]
        )
      ]
  PHas pp -> JObj [("hasPointer", ppredToJson pp)]
  PAnd a b -> JObj [("and", JArr [predToJson a, predToJson b])]
  POr a b -> JObj [("or", JArr [predToJson a, predToJson b])]
  PNot a -> JObj [("not", predToJson a)]
  PInView t f x ->
    JObj
      [ ( "inView",
          JObj
            [ ("term", termToJson t),
              ("field", JStr (fieldName f)),
              ("extract", case x of XField g -> JObj [("field", JStr (fieldName g))]; XRole r -> JObj [("role", JStr r)])
            ]
        )
      ]
  PActsFor r k s -> JObj [("actsFor", JObj [("root", JStr r), ("policy", JObj [("kind", JStr k), ("scope", JStr s)])])]

holeJ :: T.Text -> JValue
holeJ h = JObj [("hole", JStr h)]

ppredToJson :: PPred -> JValue
ppredToJson (PPred r e d c ip v) =
  obj
    [ ("role", strMatchToJson <$> r),
      ("targetEntity", (\x -> case x of EMLit s -> JStr s; EMRoot -> JObj [("var", "root")]; EMHole h -> holeJ h) <$> e),
      ("targetDelta", JStr <$> d),
      ("context", strMatchToJson <$> c),
      ("targetIsPrimitive", JBool <$> ip),
      ("targetValue", valToJson <$> v)
    ]

valToJson :: ValMatch -> JValue
valToJson v = case v of
  VCmp c a -> JObj [("vcmp", JObj [("cmp", JStr (cmpName c)), ("value", case a of VAPrim x -> primToJson x; VAHole h -> holeJ h)])]
  VBetween a b -> JObj [("between", JArr [primToJson a, primToJson b])]
  VInSet xs -> JObj [("inSet", JArr (map primToJson xs))]

strMatchToJson :: StrMatch -> JValue
strMatchToJson s = case s of
  SExact x -> JObj [("exact", JStr x)]
  SPrefix x -> JObj [("prefix", JStr x)]
  SInSet xs -> JObj [("inSet", JArr (map JStr xs))]
  SAliased (Aliased n via tr) -> JObj [("aliased", obj [("name", Just (JStr n)), ("via", JStr <$> via), ("trust", predToJson <$> tr)])]

schemaToJson :: Schema -> JValue
schemaToJson (Schema props def given) =
  JObj ([("props", JObj [(k, policyToJson x) | (k, x) <- props]) | given] ++ [("default", policyToJson def)])

policyToJson :: Policy -> JValue
policyToJson p = case p of
  PoPick o -> JObj [("pick", JObj [("order", orderToJson o)])]
  PoAll o d -> JObj [("all", obj [("order", Just (orderToJson o)), ("distinct", if d then Just (JBool True) else Nothing)])]
  PoMerge m -> JObj [("merge", JStr (mergeName m))]
  PoConflicts o -> JObj [("conflicts", JObj [("order", orderToJson o)])]
  PoAbsentAs c t -> JObj [("absentAs", JObj [("const", primToJson c), ("then", policyToJson t)])]
  where
    mergeName m = case m of
      MMax -> "max"
      MMin -> "min"
      MSum -> "sum"
      MCount -> "count"
      MAnd -> "and"
      MOr -> "or"
      MConcatSorted -> "concatSorted"

orderToJson :: Order -> JValue
orderToJson o = case o of
  OByTimestamp d -> JObj [("byTimestamp", dirJ d)]
  OByValidFrom d -> JObj [("byValidFrom", dirJ d)]
  OByAuthorRank as -> JObj [("byAuthorRank", JArr (map JStr as))]
  OByPred p t -> JObj [("byPred", JObj [("pred", predToJson p), ("then", orderToJson t)])]
  OChain os -> JObj [("chain", JArr (map orderToJson os))]
  OLexById -> "lexById"
  where
    dirJ Desc = "desc"
    dirJ Asc = "asc"

-- | The generic JSON -> CBOR interpretation of SPEC-2 §7 (object -> map,
-- array -> array, string -> tstr, number -> float, bool -> bool).
jsonToCbor :: JValue -> Either String Item
jsonToCbor v = case v of
  JStr s -> Right (TStr s)
  JNum n -> Right (Num n)
  JBool b -> Right (Bool' b)
  JArr xs -> Arr <$> mapM jsonToCbor xs
  JObj kvs -> Map <$> mapM (\(k, x) -> (,) k <$> jsonToCbor x) kvs
  JNull -> Left "null has no place in a term"

hashOf :: JValue -> String
hashOf j = case jsonToCbor j of
  Right item -> encodeHex (B.pack [0x1e, 0x20] <> blake3 (encode item))
  Left e -> error e

termHashHex :: Term -> String
termHashHex = hashOf . termToJson

schemaHashHex :: Schema -> String
schemaHashHex = hashOf . schemaToJson
