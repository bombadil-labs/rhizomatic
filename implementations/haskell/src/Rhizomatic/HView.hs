{-# LANGUAGE OverloadedStrings #-}

-- | Deltas as the evaluator holds them, the HyperView (SPEC-2 §2, SPEC-3 §4)
-- and its canonical encoding (SPEC-2 §5, ERRATA-2 E27).
module Rhizomatic.HView
  ( Delta (..),
    DSet,
    DMap,
    mkDSet,
    dsetMap,
    dsetRestrict,
    dsetWithout,
    HView (..),
    HVEntry (..),
    Expansion (..),
    hviewToCbor,
  )
where

import qualified Data.Map.Strict as M
import qualified Data.Text as T
import Rhizomatic.Cbor (Item (..))
import qualified Data.Set as S
import Rhizomatic.Delta (Claims (..), Pointer (..), deltaIdHex, targetToCbor)
import Rhizomatic.Term (Schema)

-- | A delta as the evaluator holds it: its id (lowercase hex), claims, sig.
data Delta = Delta {dId :: T.Text, dClaims :: Claims, dSig :: Maybe T.Text} deriving (Eq, Show)

-- | The evaluator's working map of deltas by id.
type DMap = M.Map T.Text Delta

-- | A delta set, keyed (and so deduplicated and ordered) by id. The
-- constructor is not exported: 'mkDSet' checks every id against its claims
-- (SPEC-2 §4.3 relies on verified ids), and the other operations only shrink
-- a verified set.
newtype DSet = DSet DMap

dsetMap :: DSet -> DMap
dsetMap (DSet m) = m

-- | Build a set; refuse any delta whose id is not the content address of its claims.
mkDSet :: [Delta] -> Either String DSet
mkDSet ds = do
  mapM_ verify ds
  Right (DSet (M.fromList [(dId d, d) | d <- ds]))
  where
    verify d = do
      want <- T.pack <$> deltaIdHex (dClaims d)
      if want == dId d
        then Right ()
        else Left ("delta id " ++ T.unpack (dId d) ++ " is not the content address of its claims (" ++ T.unpack want ++ ")")

dsetRestrict :: S.Set T.Text -> DSet -> DSet
dsetRestrict ks (DSet m) = DSet (M.restrictKeys m ks)

dsetWithout :: S.Set T.Text -> DSet -> DSet
dsetWithout ks (DSet m) = DSet (M.withoutKeys m ks)

data HView = HView {hvId :: T.Text, hvProps :: M.Map T.Text [HVEntry]} deriving (Eq, Show)

-- | An entry keeps the original delta; expansions ride beside it, keyed by
-- authored pointer index (SPEC-2 §4.5).
data HVEntry = HVEntry
  { heDelta :: Delta,
    heNegated :: Bool,
    heExp :: M.Map Int Expansion
  }
  deriving (Eq, Show)

-- | An expanded target: the child HView and the reading it names, as its
-- content address and the Schema itself.
data Expansion = Expansion {exView :: HView, exReading :: Maybe (T.Text, Schema)} deriving (Eq, Show)

hviewToCbor :: HView -> Item
hviewToCbor (HView root props) =
  Map
    [ ("id", TStr root),
      ("props", Map [(k, Arr (map entryToCbor es)) | (k, es) <- M.toList props])
    ]

entryToCbor :: HVEntry -> Item
entryToCbor (HVEntry d neg exps) =
  Map
    ( [("id", TStr (dId d)), ("claims", claims)]
        ++ [("sig", TStr s) | Just s <- [dSig d]]
        ++ [("negated", Bool' True) | neg]
    )
  where
    c = dClaims d
    -- HVClaims: author, pointers, timestamp only (E27).
    claims =
      Map
        [ ("author", TStr (cAuthor c)),
          ("pointers", Arr (zipWith ptr [0 ..] (cPointers c))),
          ("timestamp", Num (cTimestamp c))
        ]
    ptr :: Int -> Pointer -> Item
    ptr i (Pointer role tgt) =
      Map
        [ ("role", TStr role),
          ("target", maybe (targetToCbor tgt) expansionToCbor (M.lookup i exps))
        ]

expansionToCbor :: Expansion -> Item
expansionToCbor (Expansion hv rd) = case hviewToCbor hv of
  Map kvs -> Map (kvs ++ [("reading", TStr h) | Just (h, _) <- [rd]])
  other -> other
