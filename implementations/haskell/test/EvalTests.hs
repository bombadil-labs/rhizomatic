{-# LANGUAGE OverloadedStrings #-}

-- | Level 1 suites: one per file of vectors/l1-eval/.
module EvalTests (l1Suites) where

import qualified Data.Map.Strict as M
import qualified Data.Text as T
import Harness
import Rhizomatic.Cbor (encode)
import Rhizomatic.Delta (deltaIdHex)
import Rhizomatic.Eval
import Rhizomatic.Hex (encodeHex)
import Rhizomatic.Json (JValue (..))
import Rhizomatic.Profile (claimsFromJson)
import Rhizomatic.Term

l1Suites :: [(String, IO [Test])]
l1Suites =
  [ ("l1/eval-basic", casesFile "l1-eval/eval-basic.json")
  ]

-- Loading ---------------------------------------------------------------------------

field :: T.Text -> JValue -> Maybe JValue
field k (JObj kvs) = lookup k kvs
field _ _ = Nothing

textOf :: JValue -> Maybe T.Text
textOf (JStr s) = Just s
textOf _ = Nothing

-- | A fixture delta: claims parse, the pinned id recomputes.
deltaFromJson :: JValue -> Either String Delta
deltaFromJson v = do
  cj <- maybe (Left "fixture delta without claims") Right (field "claims" v)
  claims <- claimsFromJson cj
  idHex <- T.pack <$> deltaIdHex claims
  case field "id" v >>= textOf of
    Just pinned | pinned /= idHex -> Left ("fixture id " ++ T.unpack pinned ++ " does not recompute (got " ++ T.unpack idHex ++ ")")
    _ -> Right ()
  Right (Delta idHex claims (field "sig" v >>= textOf))

fixtureDeltas :: JValue -> Either String DSet
fixtureDeltas file = case field "fixture" file >>= field "deltas" of
  Just (JArr ds) -> mkDSet <$> mapM deltaFromJson ds
  _ -> Right M.empty

schemaFromJson :: JValue -> Either String HyperSchema
schemaFromJson v = do
  name <- maybe (Left "schema without name") Right (field "name" v >>= textOf)
  alg <- case field "alg" v of
    Just (JNum n) -> Right n
    _ -> Left "schema without alg"
  if alg /= 1 then Left ("unsupported alg " ++ show alg) else Right ()
  body <- either (Left . peMsg) Right (maybe (Left (ParseError InvalidShape [] "no body")) parseTerm (field "body" v))
  Right (HyperSchema name alg body)

-- | A reading: {name, alg, props, default}; the Schema is {props, default}.
readingFromJson :: JValue -> Either String (T.Text, Schema)
readingFromJson v@(JObj kvs) = do
  name <- maybe (Left "reading without name") Right (field "name" v >>= textOf)
  sc <- either (Left . peMsg) Right (parseSchema (JObj [(k, x) | (k, x) <- kvs, k `elem` ["props", "default"]]))
  Right (name, sc)
readingFromJson _ = Left "reading is not an object"

registryOf :: JValue -> Either String Registry
registryOf file = do
  hss <- case field "schemas" file of
    Just (JArr xs) -> mapM schemaFromJson xs
    _ -> Right []
  rds <- case field "readings" file of
    Just (JArr xs) -> mapM readingFromJson xs
    _ -> Right []
  buildRegistry hss rds

-- Running ---------------------------------------------------------------------------

-- | Evaluate one case's term; the canonical hex of the result.
runCase :: Registry -> DSet -> JValue -> Either String String
runCase reg ds c = do
  tj <- maybe (Left "case without term") Right (field "term" c)
  t <- either (\e -> Left ("parse: " ++ peMsg e ++ " at " ++ T.unpack (renderPath (pePath e)))) Right (parseTerm tj)
  let root = field "root" c >>= textOf
      now = case field "now" c of
        Just (JNum n) -> Just n
        _ -> Nothing
  r <- evalTerm reg (EvalOpts now root) ds t
  Right (encodeHex (encode (resultToCbor r)))

casesFile :: FilePath -> IO [Test]
casesFile path = do
  file <- loadVectors path
  case (,) <$> registryOf file <*> fixtureDeltas file of
    Left err -> pure [failure "setup" err]
    Right (reg, ds) -> do
      let cases = case field "cases" file of
            Just (JArr cs) -> cs
            _ -> []
          rejects = case field "rejects" file of
            Just (JArr rs) -> rs
            _ -> []
      pure (map (positive reg ds) cases ++ map (negative reg ds) rejects)
  where
    nameOf c = maybe "?" T.unpack (field "name" c >>= textOf)
    positive reg ds c =
      let n = nameOf c
       in case (runCase reg ds c, field "expectedCanonicalHex" c >>= textOf) of
            (Left err, _) -> failure n err
            (Right got, Just want) -> expectEq n got (T.unpack want)
            (Right _, Nothing) -> failure n "no expectedCanonicalHex"
    negative reg ds c =
      let n = "reject/" ++ nameOf c
       in case runCase reg ds c of
            Left _ -> ok n
            Right got -> failure n ("accepted; produced " ++ got)
