{-# LANGUAGE OverloadedStrings #-}

-- | Schemas as deltas (SPEC-3 §5, ERRATA-3 S3 and S6): the bootstrap gather
-- and the HyperSchema and Schema definition loaders, with an optional
-- validity time (SPEC-1 §6: a loader at @now@ ignores expired definitions).
module Rhizomatic.Load
  ( bootstrapTerm,
    DefKind (..),
    Definition (..),
    loadDefinition,
    loadHyperSchema,
    loadSchema,
    cborToJson,
  )
where

import Data.List (sortBy)
import qualified Data.Map.Strict as M
import qualified Data.Text as T
import Rhizomatic.Cbor (Item (..), decode)
import Rhizomatic.Delta (Claims (..), Pointer (..), Target (..))
import Rhizomatic.Eval
import Rhizomatic.Hex (decodeHex)
import Rhizomatic.Json (JValue (..))
import Rhizomatic.Term

-- | @rhizomatic.HyperSchemaSchema@ (and, by S6, @rhizomatic.SchemaSchema@):
-- the canonical idiom of SPEC-3 §2.
bootstrapTerm :: Term
bootstrapTerm =
  TGroup GKContext (TSelect (PHas (PPred Nothing (Just EMRoot) Nothing Nothing Nothing Nothing)) (TMask MDrop TInput))

data DefKind = HyperSchemaDef | SchemaDef deriving (Eq, Show)

prefix :: DefKind -> T.Text
prefix HyperSchemaDef = "rhizomatic.hyperschema."
prefix SchemaDef = "rhizomatic.schema."

-- | A decoded definition: its delta id, name, alg and the blob as JSON.
data Definition = Definition {defId :: T.Text, defName :: T.Text, defAlg :: Double, defBody :: JValue}

-- | Gather the definitions at @entity@, keep those of @kind@, choose the
-- latest by claimed timestamp with the ascending-id tiebreak, decode it.
-- 'Nothing' is absence.
loadDefinition :: DefKind -> Maybe Double -> DSet -> T.Text -> Either String (Maybe Definition)
loadDefinition kind now ds entity = do
  r <- evalTerm emptyRegistry (EvalOpts now (Just entity)) ds bootstrapTerm
  hv <- case r of
    RHView hv -> Right hv
    _ -> Left "bootstrap: expected an HView"
  let entries = M.findWithDefault [] "definition" (hvProps hv)
      -- SPEC-3 §5: the defines pointer itself targets this entity, context "definition".
      definesHere (Pointer role tgt) =
        role == prefix kind <> "defines" && tgt == TEntity entity (Just "definition")
      ofKind = [heDelta e | e <- entries, any definesHere (ptrs (heDelta e))]
      newestFirst = sortBy (\a b -> compare (ts b) (ts a) <> compare (dId a) (dId b)) ofKind
  case newestFirst of
    [] -> Right Nothing
    (d : _) -> Just <$> decodeDef d
  where
    ptrs d = cPointers (dClaims d)
    ts d = cTimestamp (dClaims d)
    isRole suffix (Pointer role _) = role == prefix kind <> suffix
    one suffix d = case [t | p@(Pointer _ t) <- ptrs d, isRole suffix p] of
      [t] -> Right t
      [] -> Left ("definition " ++ T.unpack (dId d) ++ " has no " ++ T.unpack (prefix kind <> suffix))
      _ -> Left ("definition " ++ T.unpack (dId d) ++ " has two " ++ T.unpack (prefix kind <> suffix))
    decodeDef d = do
      name <- one "name" d >>= \t -> case t of TString s -> Right s; _ -> Left "name must be a string"
      alg <- one "alg" d >>= \t -> case t of TNumber n -> Right n; _ -> Left "alg must be a number"
      if alg /= 1 then Left ("unsupported alg " ++ show alg) else Right ()
      hexT <- one "term" d >>= \t -> case t of TString s -> Right s; _ -> Left "term must be a hex string"
      bytes <- decodeHex (T.unpack hexT)
      item <- decode bytes
      body <- cborToJson item
      Right (Definition (dId d) name alg body)

loadHyperSchema :: Maybe Double -> DSet -> T.Text -> Either String (Maybe HyperSchema)
loadHyperSchema now ds entity = do
  md <- loadDefinition HyperSchemaDef now ds entity
  case md of
    Nothing -> Right Nothing
    Just d -> do
      body <- either (Left . peMsg) Right (parseTerm (defBody d))
      Right (Just (HyperSchema (defName d) (defAlg d) body))

loadSchema :: Maybe Double -> DSet -> T.Text -> Either String (Maybe (T.Text, Schema))
loadSchema now ds entity = do
  md <- loadDefinition SchemaDef now ds entity
  case md of
    Nothing -> Right Nothing
    Just d -> do
      sc <- either (Left . peMsg) Right (parseSchema (defBody d))
      Right (Just (defName d, sc))

-- | The generic CBOR -> JSON bridge for term blobs; a byte string has no
-- place in a term.
cborToJson :: Item -> Either String JValue
cborToJson it = case it of
  TStr s -> Right (JStr s)
  Num n -> Right (JNum n)
  Bool' b -> Right (JBool b)
  Arr xs -> JArr <$> mapM cborToJson xs
  Map kvs -> JObj <$> mapM (\(k, v) -> (,) k <$> cborToJson v) kvs
  BStr _ -> Left "a byte string has no place in a term blob"
