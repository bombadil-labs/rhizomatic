{-# LANGUAGE OverloadedStrings #-}

-- | Level 1 suites: one per file of vectors/l1-eval/.
module EvalTests (l1Suites) where

import qualified Data.Map.Strict as M
import qualified Data.Set as S
import qualified Data.Text as T
import Harness
import Rhizomatic.Cbor (encode)
import Rhizomatic.Delta (deltaIdHex)
import Rhizomatic.Eval
import Rhizomatic.Hex (encodeHex)
import Rhizomatic.Json (JValue (..))
import Rhizomatic.Anchored
import Rhizomatic.Load
import Rhizomatic.Profile (claimsFromJson)
import Rhizomatic.Resolve (View (..), viewBytes)
import Rhizomatic.Term

l1Suites :: [(String, IO [Test])]
l1Suites =
  [ ("l1/eval-basic", casesFile "l1-eval/eval-basic.json"),
    ("l1/eval-setalgebra", casesFile "l1-eval/eval-setalgebra.json"),
    ("l1/eval-parse-errors", parseErrorsFile),
    ("l1/eval-strict-keys", casesFile "l1-eval/eval-strict-keys.json"),
    ("l1/eval-hview", casesFile "l1-eval/eval-hview.json"),
    ("l1/eval-expand", casesFile "l1-eval/eval-expand.json"),
    ("l1/eval-holes", casesFile "l1-eval/eval-holes.json"),
    ("l1/eval-resolve", casesFile "l1-eval/eval-resolve.json"),
    ("l1/eval-bytes", casesFile "l1-eval/eval-bytes.json"),
    ("l1/eval-distinct", casesFile "l1-eval/eval-distinct.json"),
    ("l1/eval-reflective", casesFile "l1-eval/eval-reflective.json"),
    ("l1/eval-relational", casesFile "l1-eval/eval-relational.json"),
    ("l1/eval-aliased", aliasedFile),
    ("l1/eval-anchored", anchoredFile),
    ("l1/eval-time", timeFile),
    ("l1/schema-deltas", schemaDeltasFile)
  ]

-- | eval-aliased.json: the cases, each case's closure, and the relation
-- signatures.
aliasedFile :: IO [Test]
aliasedFile = do
  file <- loadVectors "l1-eval/eval-aliased.json"
  base <- casesOf file
  let setup = (,) <$> registryOf file <*> fixtureDeltas file
      cases = case field "cases" file of
        Just (JArr cs) -> cs
        _ -> []
      sigs = case field "signatures" file of
        Just (JArr xs) -> xs
        _ -> []
      byName = case field "fixture" file >>= field "deltas" of
        Just (JArr ds) -> [(k, d) | d <- ds, Just k <- [field "name" d >>= textOf]]
        _ -> []
  pure $ case setup of
    Left err -> [failure "setup" err]
    Right (reg, ds) ->
      base
        ++ [ closureCase reg ds c | c <- cases, Just _ <- [field "expectedClosure" c]]
        ++ [ sigCase byName s | s <- sigs]
  where
    closureCase reg ds c =
      let n = "closure/" ++ maybe "?" T.unpack (field "name" c >>= textOf)
          want = case field "expectedClosure" c of
            Just (JArr xs) -> [x | JStr x <- xs]
            _ -> []
       in case maybe (Left (ParseError InvalidShape [] "no term")) parseTerm (field "term" c) of
            Left e -> failure n (peMsg e)
            Right t -> case firstAliased t of
              Nothing -> failure n "no aliased node"
              Just a -> case aliasedClosure reg defaultOpts ds a of
                Left err -> failure n err
                Right got -> expectEq n (S.toAscList got) want
    sigCase byName s =
      let n = "signature/" ++ maybe "?" T.unpack (field "name" s >>= textOf)
          want = maybe "" T.unpack (field "canonicalHex" s >>= textOf)
       in case (field "delta" s >>= textOf) >>= (`lookup` byName) of
            Nothing -> failure n "unknown delta"
            Just dj -> case deltaFromJson dj of
              Left err -> failure n err
              Right d -> expectEq n (encodeHex (encode (relationSignature d))) want

firstAliased :: Term -> Maybe Aliased
firstAliased t = case t of
  TSelect p _ -> inPred p
  _ -> Nothing
  where
    inPred p = case p of
      PHas pp -> case (ppRole pp, ppContext pp) of
        (Just (SAliased a), _) -> Just a
        (_, Just (SAliased a)) -> Just a
        _ -> Nothing
      PAnd a b -> maybe (inPred b) Just (inPred a)
      POr a b -> maybe (inPred b) Just (inPred a)
      PNot a -> inPred a
      _ -> Nothing

-- | eval-anchored.json (SPEC-17): scope closure, static analysis, and
-- anchored reads that must equal a whole-set evaluation.
anchoredFile :: IO [Test]
anchoredFile = do
  file <- loadVectors "l1-eval/eval-anchored.json"
  let arr k = case field k file of
        Just (JArr xs) -> xs
        _ -> []
      byName = case field "fixture" file >>= field "deltas" of
        Just (JArr ds) -> [(k, d) | d <- ds, Just k <- [field "name" d >>= textOf]]
        _ -> []
      named = [(k, deltaFromJson d) | (k, d) <- byName]
      idOf k = case lookup k named of
        Just (Right d) -> Just (dId d)
        _ -> Nothing
      names c k = case field k c of
        Just (JArr xs) -> [x | JStr x <- xs]
        _ -> []
      ids c k = S.fromList [i | x <- names c k, Just i <- [idOf x]]
      nameOf c = maybe "?" T.unpack (field "name" c >>= textOf)
  pure $ case (,) <$> registryOf file <*> fixtureDeltas file of
    Left err -> [failure "setup" err]
    Right (reg, ds) ->
      [ let admitted = M.withoutKeys ds (ids c "excluded")
            got = M.keysSet (scopeOf admitted (S.fromList (names c "entities")))
         in expectEq ("scope/" ++ nameOf c) got (ids c "expectedMembers")
        | c <- arr "scopeCases"
      ]
        ++ [ let want = case field "expected" c of
                   Just e -> case field "anchored" e of
                     Just (JBool True) -> Anchored (names e "anchors")
                     _ -> Unanchored (maybe "" id (field "reason" e >>= textOf))
                   Nothing -> Unanchored "?"
              in case maybe (Left (ParseError InvalidShape [] "no term")) parseTerm (field "term" c) of
                   Left e -> failure ("analysis/" ++ nameOf c) (peMsg e)
                   Right t -> expectEq ("analysis/" ++ nameOf c) (anchorAnalysis reg t) want
             | c <- arr "analysisCases"
           ]
        ++ [ let n = "read/" ++ nameOf c
                 now = case field "now" c of
                   Just (JNum x) -> Just x
                   _ -> Nothing
                 root = maybe "" id (field "root" c >>= textOf)
                 want = maybe "" T.unpack (field "expectedCanonicalHex" c >>= textOf)
              in case maybe (Left (ParseError InvalidShape [] "no term")) parseTerm (field "term" c) of
                   Left e -> failure n (peMsg e)
                   Right t -> case (anchoredRead reg now root ds t, evalTerm reg (EvalOpts now (Just root)) ds t) of
                     (Left err, _) -> failure n err
                     (_, Left err) -> failure n ("whole-set: " ++ err)
                     (Right ar, Right whole) ->
                       let hexA = encodeHex (encode (resultToCbor (arResult ar)))
                           hexW = encodeHex (encode (resultToCbor whole))
                        in expect
                             n
                             ( arScope ar == names c "expectedScope"
                                 && M.keysSet (arMembers ar) == ids c "expectedMembers"
                                 && hexA == want
                                 && hexW == want
                             )
                             ("scope " ++ show (arScope ar) ++ " members " ++ show (M.size (arMembers ar)) ++ " anchored-equal " ++ show (hexA == want) ++ " whole-equal " ++ show (hexW == want))
             | c <- arr "readCases"
           ]

-- | eval-time.json: a named fixture; each case picks its input by name and
-- evaluates at its own now. The four rootless group cases use the file's
-- only entity (GUESSES G25).
timeFile :: IO [Test]
timeFile = do
  file <- loadVectors "l1-eval/eval-time.json"
  let named = case field "fixture" file of
        Just (JObj kvs) -> [(k, deltaFromJson v) | (k, v) <- kvs]
        _ -> []
      cases = case field "cases" file of
        Just (JArr cs) -> cs
        _ -> []
      defs = case field "expiringDefinitions" file of
        Just (JArr ds) -> ds
        _ -> []
  pure (map (timeCase named) cases ++ concatMap expiring defs)
  where
    timeCase named c =
      let n = maybe "?" T.unpack (field "name" c >>= textOf)
          result = do
            inputNames <- case field "input" c of
              Just (JArr xs) -> Right [x | JStr x <- xs]
              _ -> Left "case without input"
            ds <- mkDSet <$> mapM (\k -> maybe (Left ("no fixture " ++ T.unpack k)) id (lookup k named)) inputNames
            tj <- maybe (Left "no term") Right (field "term" c)
            t <- either (Left . peMsg) Right (parseTerm tj)
            now <- case field "now" c of
              Just (JNum x) -> Right x
              _ -> Left "case without now"
            r <- evalTerm emptyRegistry (EvalOpts (Just now) (Just "entity:time")) ds t
            let ids = case r of
                  RDSet d -> Just (M.keys d)
                  _ -> Nothing
            Right (encodeHex (encode (resultToCbor r)), ids)
       in case result of
            Left err -> failure n err
            Right (hex, ids) ->
              let wantHex = maybe "" T.unpack (field "expectedCanonicalHex" c >>= textOf)
                  wantIds = case field "expectedIds" c of
                    Just (JArr xs) -> Just [x | JStr x <- xs]
                    _ -> Nothing
               in expect n (hex == wantHex && (wantIds == Nothing || wantIds == ids)) ("got " ++ hex ++ " ids " ++ show ids)
    expiring d =
      let n = "expiring/" ++ maybe "?" T.unpack (field "entity" d >>= textOf)
          kind = if (field "kind" d >>= textOf) == Just "schema" then SchemaDef else HyperSchemaDef
          num k = case field k d of Just (JNum x) -> x; _ -> 0
          load at = do
            delta <- deltaFromJson d
            entity <- maybe (Left "no entity") Right (field "entity" d >>= textOf)
            md <- loadDefinition kind (Just at) (mkDSet [delta]) entity
            Right (defName <$> md)
          want = field "expectedName" d >>= textOf
       in [ case load (num "validAt") of
              Right got -> expectEq (n ++ "/valid") got want
              Left err -> failure (n ++ "/valid") err,
            case load (num "expiredAt") of
              Right got -> expectEq (n ++ "/expired") got Nothing
              Left err -> failure (n ++ "/expired") err
          ]

-- | schema-deltas.json: the bootstrap, term hashes, and the two loaders.
schemaDeltasFile :: IO [Test]
schemaDeltasFile = do
  file <- loadVectors "l1-eval/schema-deltas.json"
  expandFile <- loadVectors "l1-eval/eval-expand.json"
  let txt o k = maybe "" T.unpack (field k o >>= textOf)
      termCheck label o = case field "termJson" o of
        Nothing -> failure label "no termJson"
        Just tj -> case parseTerm tj of
          Left e -> failure label (peMsg e)
          Right t ->
            let hex = either (const "?") (encodeHex . encode) (jsonToCbor (termToJson t))
             in expect label (hex == txt o "canonicalCborHex" && termHashHex t == txt o "termHash") ("got " ++ hex ++ " / " ++ termHashHex t)
      boot = maybe JNull id (field "bootstrap" file)
      sschema = maybe JNull id (field "schemaSchema" file)
      hashes = case field "termHashes" file of
        Just (JArr xs) -> xs
        _ -> []
      published = maybe JNull id (field "published" file)
      pubSchema = maybe JNull id (field "publishedSchema" file)
      pinned = maybe JNull id (field "pinnedRef" file)
      loadPub = do
        d <- deltaFromJson published
        if dId d /= T.pack (txt published "deltaId") then Left "deltaId does not recompute" else Right ()
        mh <- loadHyperSchema Nothing (mkDSet [d]) (T.pack (txt published "schemaEntity"))
        maybe (Left "absent") (Right . termHashHex . hsBody) mh
      loadPubSchema = do
        d <- deltaFromJson pubSchema
        if dId d /= T.pack (txt pubSchema "deltaId") then Left "deltaId does not recompute" else Right ()
        ms <- loadSchema Nothing (mkDSet [d]) (T.pack (txt pubSchema "schemaEntity"))
        (name, sc) <- maybe (Left "absent") Right ms
        hex <- encodeHex . encode <$> jsonToCbor (schemaToJson sc)
        -- the directly serialized Schema (name and alg ride the wrapper, G26)
        direct <- case field "schemaJson" pubSchema of
          Just (JObj kvs) -> either (Left . peMsg) Right (parseSchema (JObj [(k, v) | (k, v) <- kvs, k `elem` ["props", "default"]]))
          _ -> Left "no schemaJson"
        directHex <- encodeHex . encode <$> jsonToCbor (schemaToJson direct)
        Right (name, hex, directHex)
      pinnedRun = do
        reg <- registryOf expandFile
        ds <- fixtureDeltas expandFile
        runCase reg ds pinned
  pure $
    [ termCheck "bootstrap" boot,
      expect "bootstrap-is-builtin" (termHashHex bootstrapTerm == txt boot "termHash") "the built-in bootstrap term differs",
      expect "schema-schema-hash" (termHashHex bootstrapTerm == txt sschema "termHash") "SchemaSchema hash differs"
    ]
      ++ [termCheck ("termHash/" ++ txt o "name") o | o <- hashes]
      ++ [ case loadPub of
             Right h -> expectEq "published-round-trip" h (txt published "expectedTermHash")
             Left err -> failure "published-round-trip" err,
           case loadPubSchema of
             Right (name, hex, directHex) ->
               expect
                 "published-schema-round-trip"
                 (hex == txt pubSchema "expectedSchemaHex" && directHex == hex && name == "MovieView")
                 ("got " ++ hex ++ " direct " ++ directHex)
             Left err -> failure "published-schema-round-trip" err,
           case pinnedRun of
             Right got -> expectEq "pinned-ref" got (txt pinned "expectedCanonicalHex")
             Left err -> failure "pinned-ref" err
         ]

-- | eval-parse-errors.json: the kind and the JSON Pointer are normative.
parseErrorsFile :: IO [Test]
parseErrorsFile = do
  file <- loadVectors "l1-eval/eval-parse-errors.json"
  let cases = case field "cases" file of
        Just (JArr cs) -> cs
        _ -> []
  pure (map one cases)
  where
    one c =
      let n = maybe "?" T.unpack (field "name" c >>= textOf)
          input = maybe JNull id (field "input" c)
          parsed = case field "parse" c >>= textOf of
            Just "pred" -> either Left (const (Right ())) (parsePred input)
            _ -> either Left (const (Right ())) (parseTerm input)
          err = maybe JNull id (field "error" c)
          wantKind = field "kind" err >>= textOf
          wantPaths = case (field "path" err, field "paths" err) of
            (Just (JStr p), _) -> [p]
            (_, Just (JArr ps)) -> [p | JStr p <- ps]
            _ -> []
       in case parsed of
            Right () -> failure n "accepted"
            Left pe ->
              let kind = case peKind pe of
                    UnknownOp -> "unknown-op"
                    UnknownKey -> "unknown-key"
                    InvalidShape -> "invalid-shape"
                  path = renderPath (pePath pe)
               in expect
                    n
                    (Just kind == wantKind && path `elem` wantPaths)
                    ("got " ++ T.unpack kind ++ " at " ++ show path ++ " (" ++ peMsg pe ++ "); want " ++ show wantKind ++ " at " ++ show wantPaths)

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
  -- eval-bytes.json: leafProp names a property whose own View bytes are pinned.
  case (field "leafProp" c >>= textOf, field "leafCanonicalHex" c >>= textOf, r) of
    (Just prop, Just want, RView (VObj kvs)) -> case lookup prop kvs of
      Just leaf | encodeHex (viewBytes leaf) == T.unpack want -> Right ()
      Just leaf -> Left ("leaf " ++ T.unpack prop ++ " is " ++ encodeHex (viewBytes leaf))
      Nothing -> Left ("leaf " ++ T.unpack prop ++ " is absent")
    (Just _, _, _) -> Left "leafProp without a View result"
    _ -> Right ()
  Right (encodeHex (encode (resultToCbor r)))

casesFile :: FilePath -> IO [Test]
casesFile path = do
  file <- loadVectors path
  casesOf file

casesOf :: JValue -> IO [Test]
casesOf file = do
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
            (Right got, Just want) -> case termHashCheck c of
              Just bad -> failure n bad
              Nothing -> expectEq n got (T.unpack want)
            (Right _, Nothing) -> failure n "no expectedCanonicalHex"
    termHashCheck c = case (field "termHash" c >>= textOf, field "term" c) of
      (Just want, Just tj) -> case parseTerm tj of
        Right t | termHashHex t == T.unpack want -> Nothing
        Right t -> Just ("termHash " ++ termHashHex t ++ " /= " ++ T.unpack want)
        Left e -> Just (peMsg e)
      _ -> Nothing
    negative reg ds c =
      let n = "reject/" ++ nameOf c
          reg' = case field "schemas" c of
            Just own -> case registryOf (JObj [("schemas", own), ("readings", maybe (JArr []) id (field "readings" file))]) of
              Right r -> r
              Left _ -> reg
            Nothing -> reg
       in case runCase reg' ds c of
            Left _ -> ok n
            Right got -> failure n ("accepted; produced " ++ got)
