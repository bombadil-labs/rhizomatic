{-# LANGUAGE OverloadedStrings #-}

-- | SPEC-17 (proposal): the scope S(E) of a set of entities, the static
-- anchor analysis, and anchored reads with discovery (§4, §5, §6).
module Rhizomatic.Anchored
  ( scopeOf,
    Analysis (..),
    anchorAnalysis,
    AnchoredRead (..),
    anchoredRead,
  )
where

import qualified Data.Map.Strict as M
import qualified Data.Set as S
import qualified Data.Text as T
import Rhizomatic.Delta (Claims (..), Pointer (..), Target (..))
import Rhizomatic.Eval
import Rhizomatic.Term

-- | S(E) over the admitted set: every delta pointing at an entity of E, plus
-- every negator of a member, transitively (§4).
scopeOf :: DSet -> S.Set T.Text -> DSet
scopeOf ds es = M.restrictKeys ds (close s0 (S.toList s0))
  where
    s0 =
      S.fromList
        [ dId d
          | d <- M.elems ds,
            any (\(Pointer _ t) -> case t of TEntity e _ -> S.member e es; _ -> False) (cPointers (dClaims d))
        ]
    negIndex =
      M.fromListWith
        (++)
        [(tgt, [dId n]) | n <- M.elems ds, Pointer "negates" (TDeltaRef tgt _) <- cPointers (dClaims n)]
    close acc [] = acc
    close acc (x : xs) =
      let new = [n | n <- M.findWithDefault [] x negIndex, not (S.member n acc)]
       in close (foldr S.insert acc new) (new ++ xs)

-- | The static check of §5: anchored with its static anchors, or a reason.
data Analysis = Anchored [T.Text] | Unanchored T.Text deriving (Eq, Show)

anchorAnalysis :: Registry -> Term -> Analysis
anchorAnalysis reg t
  | dsetSort t = Unanchored "result-sort"
  | otherwise = case walk M.empty t of
      Left reason -> Unanchored reason
      Right as -> Anchored (S.toAscList (S.fromList as))
  where
    dsetSort x = case x of
      TInput -> True
      TSelect _ _ -> True
      TUnion _ _ -> True
      TIntersect _ _ -> True
      TMask _ _ -> True
      _ -> False
    -- holes: the bindings of the nearest fix; Left is the reason.
    walk :: M.Map T.Text Prim -> Term -> Either T.Text [T.Text]
    walk holes x = case x of
      TInput -> Right []
      TSelect p i -> (++) <$> predA holes p <*> walk holes i
      TUnion l r -> (++) <$> walk holes l <*> walk holes r
      TIntersect l r -> (++) <$> walk holes l <*> walk holes r
      TMask (MTrust p) i -> (++) <$> predA holes p <*> walk holes i
      TMask _ i -> walk holes i
      TGroup _ i -> walk holes i
      TPrune KeepAll i -> walk holes i
      TPrune (KeepMatch sm) i -> strA sm >> walk holes i
      TExpand role sref _ i -> do
        strA role
        hs <- maybe (Left "unknown-schema") Right (lookupSchema reg sref)
        (++) <$> walk holes (hsBody hs) <*> walk holes i
      TFix sref ent binds -> do
        hs <- maybe (Left "unknown-schema") Right (lookupSchema reg sref)
        let holes' = maybe holes M.fromList binds
        (ent :) <$> walk holes' (hsBody hs)
      TResolve _ i -> walk holes i
    strA sm = case sm of
      SAliased _ -> Left "aliased"
      _ -> Right ()
    ppA (PPred r _ _ c _ _) = mapM_ strA r >> mapM_ strA c
    predA holes p = case p of
      PTrue -> Right []
      PFalse -> Right []
      PMatch {} -> Right []
      PHas pp -> ppA pp >> Right []
      PAnd a b -> (++) <$> predA holes a <*> predA holes b
      POr a b -> (++) <$> predA holes a <*> predA holes b
      PNot a -> predA holes a
      PActsFor {} -> Left "acts-for"
      PInView sub _ _ -> case sub of
        TSelect sp i -> do
          _ <- predA holes sp
          _ <- walk holes i
          case [pin | c <- conjuncts sp, Just pin <- [pinOf holes c]] of
            (Just e : _) -> Right [e]
            (Nothing : _) -> Right [] -- the ambient root: a dynamic anchor
            [] -> Left "reflection"
        _ -> Left "reflection"
    conjuncts p = case p of
      PAnd a b -> conjuncts a ++ conjuncts b
      _ -> [p]
    -- Just (Just e): a static pin; Just Nothing: the ambient root.
    pinOf holes c = case c of
      PHas pp -> case ppTargetEntity pp of
        Just (EMLit e) -> Just (Just e)
        Just EMRoot -> Just Nothing
        Just (EMHole h) -> case M.lookup h holes of
          Just (PStr e) -> Just (Just e)
          _ -> Nothing
        Nothing -> Nothing
      _ -> Nothing

-- | An anchored read: the discovered scope E*, its members S(E*), and the
-- result of evaluating over them.
data AnchoredRead = AnchoredRead {arScope :: [T.Text], arMembers :: DSet, arResult :: Result}

-- | §6 discovery: E0 = static(T) ∪ {r}; evaluate over S(Ei), add the
-- dynamic anchors, repeat until nothing new appears.
anchoredRead :: Registry -> Maybe Double -> T.Text -> DSet -> Term -> Either String AnchoredRead
anchoredRead reg now root ds t = case anchorAnalysis reg t of
  Unanchored reason -> Left ("unanchored: " ++ T.unpack reason)
  Anchored statics -> go (S.fromList (root : statics)) (0 :: Int)
  where
    opts = EvalOpts now (Just root)
    go es n
      | n > 64 = Left "anchored read: discovery did not settle"
      | otherwise = do
          let members = scopeOf ds es
          found <- dynamicAnchors reg opts members t
          let es' = foldr S.insert es found
          if es' == es
            then do
              r <- evalTerm reg opts members t
              Right (AnchoredRead (S.toAscList es) members r)
            else go es' (n + 1)
