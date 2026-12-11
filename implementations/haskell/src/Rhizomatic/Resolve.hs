{-# LANGUAGE OverloadedStrings #-}

-- | Resolution (SPEC-5): Schema x HView -> View, and the View's canonical
-- form (SPEC-5 §5).
--
-- Policy predicates (@byPred@) are tested through a function the evaluator
-- supplies, so this module needs no evaluator and stays below it.
module Rhizomatic.Resolve
  ( View (..),
    PredFn,
    resolveHView,
    applyPolicy,
    readingPreds,
    refuseAliasedReading,
    viewToCbor,
    viewBytes,
  )
where

import qualified Data.ByteString as B
import Data.List (foldl', sortBy, sortOn)
import qualified Data.Map.Strict as M
import qualified Data.Set as S
import qualified Data.Text as T
import Rhizomatic.Cbor (Item (..), encode)
import Rhizomatic.Delta (Claims (..), Pointer (..), Target (..))
import Rhizomatic.HView
import Rhizomatic.Term

data View
  = VPrim Prim
  | VBytes T.Text B.ByteString
  | VArr [View]
  | VObj [(T.Text, View)]
  deriving (Eq, Show)

-- | Lowers a policy predicate for one HView root to a delta test.
type PredFn = T.Text -> Pred -> Either String (Delta -> Bool)

viewToCbor :: View -> Item
viewToCbor v = case v of
  VPrim (PStr s) -> TStr s
  VPrim (PNum n) -> Num n
  VPrim (PBool b) -> Bool' b
  VBytes mime payload -> Map [("mime", TStr mime), ("value", BStr payload)]
  VArr xs -> Arr (map viewToCbor xs)
  VObj kvs -> Map [(k, viewToCbor x) | (k, x) <- kvs]

viewBytes :: View -> B.ByteString
viewBytes = encode . viewToCbor

-- | The byPred predicates of a reading's orders: the properties in ascending
-- name order (the canonical string order), then the default (SPEC-17 §5).
readingPreds :: Schema -> [Pred]
readingPreds sc = concatMap policyPreds (map snd (sortOn fst (scProps sc)) ++ [scDefault sc])

policyPreds :: Policy -> [Pred]
policyPreds pol = case pol of
  PoPick o -> orderPreds o
  PoAll o _ -> orderPreds o
  PoConflicts o -> orderPreds o
  PoMerge _ -> []
  PoAbsentAs _ next -> policyPreds next

orderPreds :: Order -> [Pred]
orderPreds o = case o of
  OByPred p next -> p : orderPreds next
  OChain os -> concatMap orderPreds os
  _ -> []

holdsAliased :: Pred -> Bool
holdsAliased p = case p of
  PHas pp -> isAliased (ppRole pp) || isAliased (ppContext pp)
  PAnd a b -> holdsAliased a || holdsAliased b
  POr a b -> holdsAliased a || holdsAliased b
  PNot a -> holdsAliased a
  _ -> False
  where
    isAliased m = case m of
      Just (SAliased _) -> True
      _ -> False

-- | SPEC-5 §3, ERRATA-5 R11: a reading order has no alias closure. The
-- refusal depends on the reading alone, never on the entries.
refuseAliasedPreds :: [Pred] -> Either String ()
refuseAliasedPreds ps
  | any holdsAliased ps = Left "aliased is not allowed in a reading order (ERRATA-5 R11)"
  | otherwise = Right ()

refuseAliasedReading :: Schema -> Either String ()
refuseAliasedReading = refuseAliasedPreds . readingPreds

-- | The View of an HView: every property named by the Schema, plus every
-- HView property not named (through @default@); absent values are omitted.
resolveHView :: PredFn -> Schema -> HView -> Either String View
resolveHView pf sc hv = do
  refuseAliasedReading sc
  let named = map fst (scProps sc)
      unnamed = [k | k <- M.keys (hvProps hv), k `notElem` named]
      jobs = [(k, pol) | (k, pol) <- scProps sc] ++ [(k, scDefault sc) | k <- unnamed]
  vals <- mapM (\(k, pol) -> (,) k <$> applyPolicy pf pol (M.findWithDefault [] k (hvProps hv)) (hvId hv)) jobs
  Right (VObj [(k, v) | (k, Just v) <- vals])

-- | SPEC-5 §2: one property's candidates under one Policy; Nothing is absent.
applyPolicy :: PredFn -> Policy -> [HVEntry] -> T.Text -> Either String (Maybe View)
applyPolicy pf pol entries root = refuseAliasedPreds (policyPreds pol) >> applyPolicy' pf pol entries root

applyPolicy' :: PredFn -> Policy -> [HVEntry] -> T.Text -> Either String (Maybe View)
applyPolicy' pf pol entries root = case pol of
  PoPick o -> do
    ordered <- orderEntries pf root o entries
    case ordered of
      [] -> Right Nothing
      (e : _) -> Just <$> candidate pf root e
  PoAll o distinct -> do
    ordered <- orderEntries pf root o entries
    vs <- mapM (candidate pf root) ordered
    let vs' = if distinct then dedup vs else vs
    Right (if null entries then Nothing else Just (VArr vs'))
  PoConflicts o -> do
    ordered <- orderEntries pf root o entries
    vs <- dedup <$> mapM (candidate pf root) ordered
    Right (if length vs >= 2 then Just (VArr vs) else Nothing)
  PoMerge fn -> do
    let byId = sortBy (\a b -> compare (dId (heDelta a)) (dId (heDelta b))) entries
    vs <- mapM (candidate pf root) byId
    Right (merge fn vs (length entries))
  PoAbsentAs c next -> do
    r <- applyPolicy pf next entries root
    Right (Just (maybe (VPrim c) id r))

dedup :: [View] -> [View]
dedup = go S.empty
  where
    go _ [] = []
    go seen (v : vs)
      | S.member b seen = go seen vs
      | otherwise = v : go (S.insert b seen) vs
      where
        b = viewBytes v

merge :: MergeFn -> [View] -> Int -> Maybe View
merge fn vs n = case fn of
  MCount -> if n == 0 then Nothing else Just (VPrim (PNum (fromIntegral n)))
  MMax -> pickBy GT prims
  MMin -> pickBy LT prims
  MSum -> case [x | VPrim (PNum x) <- vs] of
    [] -> Nothing
    (x : xs) -> finiteSum (foldl' (+) x xs)
  MAnd -> case [b | VPrim (PBool b) <- vs] of
    [] -> Nothing
    bs -> Just (VPrim (PBool (and bs)))
  MOr -> case [b | VPrim (PBool b) <- vs] of
    [] -> Nothing
    bs -> Just (VPrim (PBool (or bs)))
  MConcatSorted -> case prims of
    [] -> Nothing
    ps -> Just (VArr (map VPrim (sortBy compareCanon ps)))
  where
    prims = [p | VPrim p <- vs]
    pickBy want ps = case ps of
      [] -> Nothing
      (x : xs) -> Just (VPrim (foldl' (\a b -> if compareCanon b a == want then b else a) x xs))

-- | Finite claims can overflow. A View holds only finite numbers (SPEC-1
-- §2.1), so a sum whose fold is not finite is absent (SPEC-5 §3, ERRATA-5
-- R10, issue #257).
finiteSum :: Double -> Maybe View
finiteSum total
  | isInfinite total || isNaN total = Nothing
  | otherwise = Just (VPrim (PNum total))

-- | Sort by the Order, then by ascending delta id (the implicit tiebreak).
orderEntries :: PredFn -> T.Text -> Order -> [HVEntry] -> Either String [HVEntry]
orderEntries pf root o es = do
  cmp <- comparator pf root o
  Right (sortBy (\a b -> cmp (heDelta a) (heDelta b) <> compare (dId (heDelta a)) (dId (heDelta b))) es)

comparator :: PredFn -> T.Text -> Order -> Either String (Delta -> Delta -> Ordering)
comparator pf root o = case o of
  OByTimestamp d -> Right (dir d (\x -> cTimestamp (dClaims x)))
  OByValidFrom d -> Right (dir d (\x -> cValidFrom (dClaims x)))
  OByAuthorRank as -> do
    let rank x = maybe (length as) id (lookup (cAuthor (dClaims x)) (zip as [0 :: Int ..]))
    Right (\a b -> compare (rank a) (rank b))
  OByPred p next -> do
    test <- pf root p
    rest <- comparator pf root next
    Right (\a b -> compare (not (test a)) (not (test b)) <> rest a b)
  OChain os -> do
    cs <- mapM (comparator pf root) os
    Right (\a b -> mconcat [c a b | c <- cs])
  OLexById -> Right (\a b -> compare (dId a) (dId b))
  where
    dir Desc f a b = compare (f b) (f a)
    dir Asc f a b = compare (f a) (f b)

-- | SPEC-5 §2.1 candidate value extraction.
candidate :: PredFn -> T.Text -> HVEntry -> Either String View
candidate pf root e = do
  let ptrs = zip [0 :: Int ..] (cPointers (dClaims (heDelta e)))
      payload = [(i, p) | (i, p@(Pointer _ tgt)) <- ptrs, not (filing tgt)]
  rendered <- mapM (\(i, Pointer role tgt) -> (,) role <$> render i tgt) payload
  Right $ case rendered of
    [] -> VPrim (PBool True)
    [(_, v)] -> v
    many -> VObj (collect many)
  where
    filing (TEntity eid _) = eid == root
    filing _ = False
    render i tgt = case M.lookup i (heExp e) of
      Just (Expansion child rd) -> case rd of
        Nothing -> Left "resolve: an expansion names no reading (a legacy body); there is no fallback to the parent's Schema (SPEC-5 §4)"
        Just (_, sc) -> resolveHView pf sc child
      Nothing -> Right $ case tgt of
        TString s -> VPrim (PStr s)
        TNumber n -> VPrim (PNum n)
        TBool b -> VPrim (PBool b)
        TBytes mime payload -> VBytes mime payload
        TEntity eid _ -> VPrim (PStr eid)
        TDeltaRef did _ -> VPrim (PStr did)
    collect kvs =
      let roles = foldr (\(r, _) acc -> if r `elem` acc then acc else r : acc) [] kvs
          firstOrder = dedupOrder (map fst kvs)
          grouped = M.fromListWith (flip (++)) [(r, [v]) | (r, v) <- kvs]
       in [ (r, case M.findWithDefault [] r grouped of [v] -> v; vs -> VArr vs)
            | r <- firstOrder,
              r `elem` roles
          ]
    dedupOrder = go S.empty
      where
        go _ [] = []
        go seen (x : xs)
          | S.member x seen = go seen xs
          | otherwise = x : go (S.insert x seen) xs
