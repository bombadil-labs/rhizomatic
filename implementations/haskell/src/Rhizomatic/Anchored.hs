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
scopeOf set es = dsetRestrict (close s0 (S.toList s0)) set
  where
    ds = dsetMap set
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
  | otherwise = case walk [] M.empty t of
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
    -- path: the schemas the walk is inside; holes: the bindings of the
    -- nearest fix; Left is the reason.
    walk :: [T.Text] -> M.Map T.Text Prim -> Term -> Either T.Text [T.Text]
    walk path holes x = case x of
      TInput -> Right []
      TSelect p i -> (++) <$> predA path holes p <*> walk path holes i
      TUnion l r -> (++) <$> walk path holes l <*> walk path holes r
      TIntersect l r -> (++) <$> walk path holes l <*> walk path holes r
      TMask (MTrust p) i -> (++) <$> predA path holes p <*> walk path holes i
      TMask _ i -> walk path holes i
      TGroup _ i -> walk path holes i
      TPrune KeepAll i -> walk path holes i
      TPrune (KeepMatch sm) i -> strA sm >> walk path holes i
      TExpand role sref rref i -> do
        strA role
        hs <- enter path sref
        -- the child's reading resolves its expansions: its orders count too
        mapM_ (\r -> maybe (Left "unknown-schema") (schemaA path holes) (lookupReading reg r)) rref
        (++) <$> walk (hsName hs : path) holes (hsBody hs) <*> walk path holes i
      TFix sref ent binds -> do
        hs <- enter path sref
        let holes' = maybe holes M.fromList binds
        (ent :) <$> walk (hsName hs : path) holes' (hsBody hs)
      TResolve sc i -> schemaA path holes sc >> walk path holes i
    -- A reading order can read the source: a byPred predicate with an
    -- aliased StrMatch computes its closure over the ambient input (GUESSES G37).
    schemaA path holes sc = mapM_ (policyA path holes) (scDefault sc : map snd (scProps sc))
    policyA path holes pol = case pol of
      PoPick o -> orderA path holes o
      PoAll o _ -> orderA path holes o
      PoConflicts o -> orderA path holes o
      PoMerge _ -> Right ()
      PoAbsentAs _ next -> policyA path holes next
    orderA path holes o = case o of
      OByPred p next -> predA path holes p >> orderA path holes next
      OChain os -> mapM_ (orderA path holes) os
      _ -> Right ()
    -- A schema already on the path is a reference cycle: the walk ends there.
    enter path sref = case lookupSchema reg sref of
      Nothing -> Left "unknown-schema"
      Just hs
        | hsName hs `elem` path -> Left "reference-cycle"
        | otherwise -> Right hs
    strA sm = case sm of
      SAliased _ -> Left "aliased"
      _ -> Right ()
    ppA (PPred r _ _ c _ _) = mapM_ strA r >> mapM_ strA c
    predA path holes p = case p of
      PTrue -> Right []
      PFalse -> Right []
      PMatch {} -> Right []
      PHas pp -> ppA pp >> Right []
      PAnd a b -> (++) <$> predA path holes a <*> predA path holes b
      POr a b -> (++) <$> predA path holes a <*> predA path holes b
      PNot a -> predA path holes a
      PActsFor {} -> Left "acts-for"
      PInView sub _ _ -> case sub of
        TSelect sp i -> do
          _ <- predA path holes sp
          _ <- walk path holes i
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
  Anchored statics -> do
    depth <- expansionDepth reg t
    go depth (S.fromList (root : statics)) 0
  where
    opts = EvalOpts now (Just root)
    -- §6: at most the expansion depth plus one rounds.
    go depth es n
      | n > depth = Left ("anchored read: discovery did not settle in " ++ show (depth + 1) ++ " rounds")
      | otherwise = do
          let members = scopeOf ds es
          found <- dynamicAnchors reg opts members t
          let es' = foldr S.insert es found
          if es' == es
            then do
              r <- evalTerm reg opts members t
              Right (AnchoredRead (S.toAscList es) members r)
            else go depth es' (n + 1)

-- | The longest chain of expansions a term can run through the registry: the
-- bound on discovery rounds (§6). A reference cycle is an error.
expansionDepth :: Registry -> Term -> Either String Int
expansionDepth reg = depthT []
  where
    depthT path t = case t of
      TExpand _ sref _ i -> do
        below <- depthT path i
        child <- bodyDepth path sref
        Right (max below (1 + child))
      TFix sref _ _ -> bodyDepth path sref
      TPrune _ i -> depthT path i
      TResolve _ i -> depthT path i
      _ -> Right 0
    bodyDepth path sref = case lookupSchema reg sref of
      Nothing -> Left ("unknown schema " ++ show sref)
      Just hs
        | hsName hs `elem` path -> Left ("reference cycle through " ++ T.unpack (hsName hs))
        | otherwise -> depthT (hsName hs : path) (hsBody hs)
