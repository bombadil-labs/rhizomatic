{-# LANGUAGE OverloadedStrings #-}

-- | Level 1 suites: one per file of vectors/l1-eval/.
module EvalTests (l1Suites) where

import qualified Data.Map.Strict as M
import qualified Data.Set as S
import qualified Data.Text as T
import Harness
import Data.List (isInfixOf, isSuffixOf)
import Rhizomatic.Base64Url (encodeB64u)
import Rhizomatic.Cbor (Item (..), encode)
import Rhizomatic.Delta (Claims (..), Pointer (..), Target (..), deltaIdHex)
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
  [ ("l1/eval-basic", casesFile "l1-eval/eval-basic.json" ["fixture", "cases"]),
    ("l1/eval-setalgebra", rejectsFile "l1-eval/eval-setalgebra.json" ["fixture", "cases", "rejects"] 7),
    ("l1/eval-parse-errors", parseErrorsFile),
    ("l1/eval-strict-keys", rejectsFile "l1-eval/eval-strict-keys.json" ["rejects"] 24),
    ("l1/eval-hview", casesFile "l1-eval/eval-hview.json" ["fixture", "cases"]),
    ("l1/eval-expand", casesFile "l1-eval/eval-expand.json" ["fixture", "schemas", "readings", "cases"]),
    ("l1/eval-holes", casesFile "l1-eval/eval-holes.json" ["fixture", "schemas", "cases"]),
    ("l1/eval-resolve", rejectsFile "l1-eval/eval-resolve.json" ["fixture", "schemas", "readings", "cases", "rejects"] 3),
    ("l1/eval-bytes", casesFile "l1-eval/eval-bytes.json" ["fixture", "schemas", "cases"]),
    ("l1/eval-distinct", rejectsFile "l1-eval/eval-distinct.json" ["fixture", "schemas", "cases", "rejects"] 3),
    ("l1/eval-reflective", casesFile "l1-eval/eval-reflective.json" ["fixture", "cases"]),
    ("l1/eval-relational", rejectsFile "l1-eval/eval-relational.json" ["fixture", "cases", "rejects"] 3),
    ("l1/eval-aliased", aliasedFile),
    ("l1/eval-anchored", anchoredFile),
    ("l1/eval-time", timeFile),
    ("l1/schema-deltas", schemaDeltasFile),
    ("l1/review-rails", reviewRails)
  ]

-- | eval-aliased.json: the cases, each case's closure, and the relation
-- signatures.
aliasedFile :: IO [Test]
aliasedFile = do
  file <- loadVectors "l1-eval/eval-aliased.json"
  base <- casesOf ["fixture", "schemas", "cases", "signatures"] file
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
              Right d ->
                let sigJson = case relationSignature d of
                      Arr pairs -> JArr [JArr [JStr x | TStr x <- ps] | Arr ps <- pairs]
                      _ -> JNull
                    wantJson = maybe JNull id (field "signature" s)
                 in expect
                      n
                      (encodeHex (encode (relationSignature d)) == want && jsonEq sigJson wantJson)
                      ("got " ++ encodeHex (encode (relationSignature d)) ++ " / " ++ show sigJson)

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
  pure . guarded ["fixture", "schemas", "readings", "scopeCases", "analysisCases", "readCases"] file $ case (,) <$> registryOf file <*> fixtureDeltas file of
    Left err -> [failure "setup" err]
    Right (reg, ds) ->
      [ let admitted = dsetWithout (ids c "excluded") ds
            got = M.keysSet (dsetMap (scopeOf admitted (S.fromList (names c "entities"))))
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
                                 && M.keysSet (dsetMap (arMembers ar)) == ids c "expectedMembers"
                                 && hexA == want
                                 && hexW == want
                             )
                             ("scope " ++ show (arScope ar) ++ " members " ++ show (M.size (dsetMap (arMembers ar))) ++ " anchored-equal " ++ show (hexA == want) ++ " whole-equal " ++ show (hexW == want))
             | c <- arr "readCases"
           ]

-- | eval-time.json: a named fixture; each case picks its input by name and
-- evaluates at its own now and its own root (GUESSES G25, closed by issue
-- #260). Each reject spells a non-finite now; the read must refuse it.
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
      rejects = case field "rejects" file of
        Just (JArr rs) -> rs
        _ -> []
  pure
    ( guarded
        ["fixture", "cases", "rejects", "expiringDefinitions"]
        file
        ( map (timeCase named) cases
            ++ [rejectNames rejects]
            ++ map (timeReject named) rejects
            ++ concatMap expiring defs
        )
    )
  where
    timeCase named c =
      let n = maybe "?" T.unpack (field "name" c >>= textOf)
          result = do
            inputNames <- case field "input" c of
              Just (JArr xs) -> Right [x | JStr x <- xs]
              _ -> Left "case without input"
            ds <- mapM (\k -> maybe (Left ("no fixture " ++ T.unpack k)) id (lookup k named)) inputNames >>= mkDSetE
            tj <- maybe (Left "no term") Right (field "term" c)
            t <- either (Left . peMsg) Right (parseTerm tj)
            now <- case field "now" c of
              Just (JNum x) -> Right x
              _ -> Left "case without now"
            r <- evalTerm emptyRegistry (EvalOpts (Just now) (field "root" c >>= textOf)) ds t
            let ids = case r of
                  RDSet d -> Just (M.keys d)
                  _ -> Nothing
            Right (encodeHex (encode (resultToCbor r)), ids, r)
          -- SPEC-5 §5: the JSON View is pinned here too.
          viewOk r = case field "expectedView" c of
            Nothing -> True
            Just want -> case r of
              RView v -> jsonEq (viewJson v) want
              _ -> False
       in case result of
            Left err -> failure n err
            Right (hex, ids, r) ->
              let wantHex = maybe "" T.unpack (field "expectedCanonicalHex" c >>= textOf)
                  wantIds = case field "expectedIds" c of
                    Just (JArr xs) -> Just [x | JStr x <- xs]
                    _ -> Nothing
               in expect n (hex == wantHex && (wantIds == Nothing || wantIds == ids) && viewOk r) ("got " ++ hex ++ " ids " ++ show ids ++ " expectedView " ++ show (viewOk r))
    -- The file holds exactly the three spelled rejects, so none drops silently.
    rejectNames rs =
      expectEq
        "rejects/names"
        [(field "name" r >>= textOf, field "now" r >>= textOf) | r <- rs]
        [ (Just "now-nan-rejected", Just "NaN"),
          (Just "now-positive-infinity-rejected", Just "Infinity"),
          (Just "now-negative-infinity-rejected", Just "-Infinity")
        ]
    -- vectors/README.md, "Non-finite numbers": the string stands for the
    -- IEEE-754 value; the runner passes the Double, never the string. Any
    -- other string is a fault of the vector or the runner.
    timeReject named c =
      let n = "reject/" ++ maybe "?" T.unpack (field "name" c >>= textOf)
          result = do
            now <- case field "now" c >>= textOf of
              Just "NaN" -> Right (0 / 0)
              Just "Infinity" -> Right (1 / 0)
              Just "-Infinity" -> Right (-1 / 0)
              _ -> Left "now is not a spelled non-finite number"
            inputNames <- case field "input" c of
              Just (JArr xs) -> Right [x | JStr x <- xs]
              _ -> Left "reject without input"
            ds <- mapM (\k -> maybe (Left ("no fixture " ++ T.unpack k)) id (lookup k named)) inputNames >>= mkDSetE
            tj <- maybe (Left "no term") Right (field "term" c)
            t <- either (Left . peMsg) Right (parseTerm tj)
            Right (evalTerm emptyRegistry (EvalOpts (Just now) Nothing) ds t)
       in case result of
            Left err -> failure n err
            Right (Left err) -> expect n ("finite" `isInfixOf` err) ("refused for another reason: " ++ err)
            Right (Right r) -> failure n ("accepted; produced " ++ encodeHex (encode (resultToCbor r)))
    expiring d =
      let n = "expiring/" ++ maybe "?" T.unpack (field "entity" d >>= textOf)
          kind = if (field "kind" d >>= textOf) == Just "schema" then SchemaDef else HyperSchemaDef
          num k = case field k d of Just (JNum x) -> x; _ -> 0
          load at = do
            delta <- deltaFromJson d
            entity <- maybe (Left "no entity") Right (field "entity" d >>= textOf)
            set1 <- mkDSetE [delta]
            md <- loadDefinition kind (Just at) set1 entity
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
        set1 <- mkDSetE [d]
        mh <- loadHyperSchema Nothing set1 (T.pack (txt published "schemaEntity"))
        maybe (Left "absent") (Right . termHashHex . hsBody) mh
      loadPubSchema = do
        d <- deltaFromJson pubSchema
        if dId d /= T.pack (txt pubSchema "deltaId") then Left "deltaId does not recompute" else Right ()
        set1 <- mkDSetE [d]
        md <- loadDefinition SchemaDef Nothing set1 (T.pack (txt pubSchema "schemaEntity"))
        def' <- maybe (Left "absent") Right md
        sc <- either (Left . peMsg) Right (parseSchema (defBody def'))
        let name = defName def'
            wantName = maybe "" id (field "schemaJson" pubSchema >>= field "name" >>= textOf)
            wantAlg = case field "schemaJson" pubSchema >>= field "alg" of
              Just (JNum x) -> x
              _ -> -1
        if name /= wantName || defAlg def' /= wantAlg then Left ("name/alg " ++ show (name, defAlg def')) else Right ()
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
  pure . guarded ["bootstrap", "schemaSchema", "publishedSchema", "termHashes", "published", "pinnedRef"] file $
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
                 (hex == txt pubSchema "expectedSchemaHex" && directHex == hex && not (T.null name))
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
  pure (guarded ["cases"] file (map one cases))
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
  Just (JArr ds) -> mapM deltaFromJson ds >>= mkDSetE
  _ -> mkDSetE []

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

-- | Evaluate one case's term.
runCaseR :: Registry -> DSet -> JValue -> Either String Result
runCaseR reg ds c = do
  tj <- maybe (Left "case without term") Right (field "term" c)
  t <- either (\e -> Left ("parse: " ++ peMsg e ++ " at " ++ T.unpack (renderPath (pePath e)))) Right (parseTerm tj)
  let root = field "root" c >>= textOf
      now = case field "now" c of
        Just (JNum n) -> Just n
        _ -> Nothing
  evalTerm reg (EvalOpts now root) ds t

-- | The canonical hex of a case's result, with its pinned bytes leaf checked.
runCase :: Registry -> DSet -> JValue -> Either String String
runCase reg ds c = do
  r <- runCaseR reg ds c
  -- eval-bytes.json: leafProp names a property whose own View bytes are pinned.
  case (field "leafProp" c >>= textOf, field "leafCanonicalHex" c >>= textOf, r) of
    (Just prop, Just want, RView (VObj kvs)) -> case lookup prop kvs of
      Just leaf | encodeHex (viewBytes leaf) == T.unpack want -> Right ()
      Just leaf -> Left ("leaf " ++ T.unpack prop ++ " is " ++ encodeHex (viewBytes leaf))
      Nothing -> Left ("leaf " ++ T.unpack prop ++ " is absent")
    (Just _, _, _) -> Left "leafProp without a View result"
    _ -> Right ()
  -- SPEC-5 §5: the JSON rendering of a View is pinned too.
  case field "expectedView" c of
    Nothing -> Right ()
    Just want -> case r of
      RView v
        | jsonEq (viewJson v) want -> Right ()
        | otherwise -> Left ("expectedView differs: got " ++ show (viewJson v))
      _ -> Left "expectedView without a View result"
  -- The informative echo (GUESSES G3, G36).
  case field "expected" c of
    Nothing -> Right ()
    Just want
      | jsonEq (echoOf r) (normalizeEcho want) -> Right ()
      | otherwise -> Left ("expected echo differs: got " ++ show (echoOf r))
  Right (encodeHex (encode (resultToCbor r)))

-- JSON renderings -------------------------------------------------------------------

-- | SPEC-5 §5: a View in JSON; a bytes leaf's value is unpadded base64url.
viewJson :: View -> JValue
viewJson v = case v of
  VPrim p -> primToJson p
  VBytes mime b -> JObj [("mime", JStr mime), ("value", JStr (T.pack (encodeB64u b)))]
  VArr xs -> JArr (map viewJson xs)
  VObj kvs -> JObj [(k, viewJson x) | (k, x) <- kvs]

-- | JSON equality; object keys are unordered.
jsonEq :: JValue -> JValue -> Bool
jsonEq a b = case (a, b) of
  (JObj xs, JObj ys) ->
    length xs == length ys && all (\(k, x) -> maybe False (jsonEq x) (lookup k ys)) xs
  (JArr xs, JArr ys) -> length xs == length ys && and (zipWith jsonEq xs ys)
  _ -> a == b

-- | The echo of a result: DSet ids; annotate ids and negated; an HView's
-- entry ids per property; a View as itself.
echoOf :: Result -> JValue
echoOf r = case r of
  RDSet d -> JObj [("ids", JArr (map JStr (M.keys d)))]
  RAnnot d n -> JObj [("ids", JArr (map JStr (M.keys d))), ("negated", JArr (map JStr (S.toAscList n)))]
  RHView hv ->
    JObj
      [ ("id", JStr (hvId hv)),
        ("props", JObj [(k, JArr [JStr (dId (heDelta e)) | e <- es]) | (k, es) <- M.toList (hvProps hv)])
      ]
  RView v -> viewJson v

-- | The two HView echo shapes of the vectors (G36): entries as bare ids or as {"id": ...}.
normalizeEcho :: JValue -> JValue
normalizeEcho e = case (field "props" e, field "id" e) of
  (Just (JObj props), Just i) ->
    JObj [("id", i), ("props", JObj [(k, JArr (map entryId es)) | (k, JArr es) <- props])]
  _ -> e
  where
    entryId x = case x of
      JObj _ -> maybe x id (field "id" x)
      _ -> x

-- Files of cases ---------------------------------------------------------------------

numField :: T.Text -> JValue -> Maybe Double
numField k c = case field k c of
  Just (JNum x) -> Just x
  _ -> Nothing

-- | Every runner names the top-level keys its file must hold. A missing or
-- empty key is a failure, never zero checks.
missingKey :: [T.Text] -> JValue -> Maybe String
missingKey keys file = case [k | k <- keys, not (present k)] of
  (k : _) -> Just ("required key " ++ show k ++ " is missing, empty or of the wrong shape")
  [] -> Nothing
  where
    -- A fixture and the single-record keys of schema-deltas.json are
    -- non-empty objects; every other main key is a non-empty array of objects.
    present k = case field k file of
      Just (JArr xs@(_ : _)) -> k `notElem` objectKeys && all isObj xs
      Just o@(JObj (_ : _)) | k `elem` objectKeys -> case field "deltas" o of
        Nothing -> True
        Just (JArr ds@(_ : _)) -> all isObj ds
        _ -> False
      _ -> False
    objectKeys = ["fixture", "bootstrap", "schemaSchema", "publishedSchema", "published", "pinnedRef"]
    isObj x = case x of
      JObj _ -> True
      _ -> False

guarded :: [T.Text] -> JValue -> [Test] -> [Test]
guarded keys file tests = maybe tests (\e -> [failure "setup" e]) (missingKey keys file)

-- | A case file with the keys it must hold, each present and non-empty.
casesFile :: FilePath -> [T.Text] -> IO [Test]
casesFile path keys = do
  file <- loadVectors path
  casesOf keys file

-- | A case file whose rejects list holds exactly n entries, so that none drops silently.
rejectsFile :: FilePath -> [T.Text] -> Int -> IO [Test]
rejectsFile path keys n = do
  file <- loadVectors path
  tests <- casesOf keys file
  let count = case field "rejects" file of
        Just (JArr xs) -> length xs
        _ -> 0
  pure (expectEq "rejects/count" count n : tests)

-- | What a reject must do: fail at parse time with a §8 kind, or parse and
-- fail at evaluation with a message that holds the given text. The vectors
-- pin no kind outside eval-parse-errors.json; these are this runner's own.
-- AtInsert: the input set refuses the reject's forgedDelta (SPEC-2 §4.3).
data RejectWant = AtParse ErrKind | AtEval String | AtInsert

rejectWant :: String -> Maybe RejectWant
rejectWant n = case n of
  "unknown-op-rejected" -> Just (AtParse UnknownOp)
  "removed-difference-rejected" -> Just (AtParse UnknownOp)
  "intersect-wrong-operand-keys-rejected" -> Just (AtParse UnknownKey)
  "intersect-missing-operand-rejected" -> Just (AtParse InvalidShape)
  -- The vector names the root (issue #260), so the group succeeds and only
  -- the sort check can refuse the term.
  "intersect-hview-operand-rejected" -> Just (AtEval "DSet-sort")
  "forged-id-rejected" -> Just AtInsert
  "forged-held-id-rejected" -> Just AtInsert
  "product-op-rejected" -> Just (AtParse UnknownOp)
  "join-op-rejected" -> Just (AtParse UnknownOp)
  "nested-product-rejected" -> Just (AtParse UnknownOp)
  "distinct-false-rejected" -> Just (AtParse InvalidShape)
  "distinct-nonboolean-rejected" -> Just (AtParse InvalidShape)
  "pick-distinct-unknown-key-rejected" -> Just (AtParse UnknownKey)
  "legacy-expand-resolve-rejected" -> Just (AtEval "names no reading")
  "aliased-reading-order-one-entry" -> Just (AtEval "aliased is not allowed in a reading order")
  "aliased-reading-order-of-an-expand-that-expands-nothing" -> Just (AtEval "aliased is not allowed in a reading order")
  "expand-misspelled-reading" -> Just (AtParse UnknownKey)
  "groupkey-const-removed" -> Just (AtParse UnknownKey)
  _
    | "unknown-key" `isInfixOf` n -> Just (AtParse UnknownKey)
    | "-ambiguous" `isSuffixOf` n -> Just (AtParse InvalidShape)
    | otherwise -> Nothing

kindName :: ErrKind -> T.Text
kindName UnknownOp = "unknown-op"
kindName UnknownKey = "unknown-key"
kindName InvalidShape = "invalid-shape"

casesOf :: [T.Text] -> JValue -> IO [Test]
casesOf keys file = pure . guarded keys file $ case (,) <$> registryOf file <*> fixtureDeltas file of
  Left err -> [failure "setup" err]
  Right (reg, ds) -> map (positive reg ds) (arr "cases") ++ map (negative reg ds) (arr "rejects")
  where
    arr k = case field k file of
      Just (JArr xs) -> xs
      _ -> []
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
    -- A case's own schemas replace the file's (G19); they must build.
    ownRegistry reg c = case field "schemas" c of
      Nothing -> Right reg
      Just own -> registryOf (JObj [("schemas", own), ("readings", maybe (JArr []) id (field "readings" file))])
    -- The forged delta keeps its given id: the set, not this runner, must check it.
    forgedOf c = case field "forgedDelta" c of
      Nothing -> Right Nothing
      Just fj -> do
        cj <- maybe (Left "forgedDelta without claims") Right (field "claims" fj)
        claims <- claimsFromJson cj
        fid <- maybe (Left "forgedDelta without id") Right (field "id" fj >>= textOf)
        Right (Just (Delta fid claims Nothing))
    refused deltas = case mkDSetE deltas of
      Left err
        | "content address" `isInfixOf` err -> Right ()
        | otherwise -> Left ("refused for another reason: " ++ err)
      Right _ -> Left "the set accepted the forged delta"
    negative reg ds c =
      let n = "reject/" ++ nameOf c
          held = M.elems (dsetMap ds)
       in case (rejectWant (nameOf c), ownRegistry reg c, field "term" c) of
            (Nothing, _, _) -> failure n "the runner has no expectation for this reject"
            (_, Left err, _) -> failure n ("its own schemas do not build: " ++ err)
            (_, _, Nothing) -> failure n "no term"
            (Just AtInsert, _, Just _) -> case forgedOf c of
              Left err -> failure n err
              Right Nothing -> failure n "an insert reject without forgedDelta"
              -- The set refuses it after the fixture deltas and before them (issue #276).
              Right (Just f) -> case mapM_ refused [held ++ [f], f : held] of
                Left err -> failure n err
                Right () -> ok n
            (Just want, Right reg', Just tj) -> case (want, parseTerm tj) of
              (AtParse k, Left pe)
                | peKind pe /= k -> failure n ("refused at parse with " ++ show (peKind pe) ++ ", want " ++ show k ++ ": " ++ peMsg pe)
                -- eval-strict-keys.json pins the kind, and the path where it gives one.
                | Just pinnedKind <- field "error" c >>= field "kind" >>= textOf,
                  pinnedKind /= kindName (peKind pe) ->
                    failure n ("kind " ++ T.unpack (kindName (peKind pe)) ++ ", pinned " ++ T.unpack pinnedKind)
                | Just pinnedPath <- field "error" c >>= field "path" >>= textOf,
                  pinnedPath /= renderPath (pePath pe) ->
                    failure n ("path " ++ T.unpack (renderPath (pePath pe)) ++ ", pinned " ++ T.unpack pinnedPath)
                | otherwise -> ok n
              (AtParse _, Right _) -> failure n "parsed; it must fail at parse time"
              (AtEval _, Left pe) -> failure n ("refused at parse (" ++ peMsg pe ++ "); it must fail at evaluation")
              (AtEval msg, Right t) -> case evalTerm reg' (EvalOpts (numField "now" c) (field "root" c >>= textOf)) ds t of
                Left err
                  | msg `isInfixOf` err -> ok n
                  | otherwise -> failure n ("refused for another reason: " ++ err)
                Right r -> failure n ("accepted; produced " ++ encodeHex (encode (resultToCbor r)))

-- Review rails (PR #241) -----------------------------------------------------------------

-- | Checks of my own for the review findings. Each builds its input here.
reviewRails :: IO [Test]
reviewRails = do
  basic <- loadVectors "l1-eval/eval-basic.json"
  let isFailure (_, r) = either (const True) (const False) r
  missingCases <- casesOf ["fixture", "cases"] (JObj [])
  renamedCases <- casesOf ["fixture", "cases"] (JObj [("fixture", maybe JNull id (field "fixture" basic)), ("kases", JArr [JNull])])
  brokenOwn <-
    casesOf
      ["fixture", "rejects"]
      ( JObj
          [ ("fixture", maybe JNull id (field "fixture" basic)),
            ( "rejects",
              JArr
                [ JObj
                    [ ("name", "legacy-expand-resolve-rejected"),
                      ( "schemas",
                        JArr [JObj [("name", "Broken"), ("alg", JNum 1), ("body", JObj [("op", "fix"), ("schema", "Missing"), ("entity", "e")])]]
                      ),
                      ("term", JObj [("op", "fix"), ("schema", "Broken"), ("entity", "movie:matrix")])
                    ]
                ]
            )
          ]
      )
  -- The shared registry accepts this term; the case's own registry is
  -- broken. Only a refusal for the broken registry passes (no fallback).
  let good = JObj [("name", "Good"), ("alg", JNum 1), ("body", JObj [("op", "group"), ("key", "byTargetContext"), ("in", "input")])]
  fallback <-
    casesOf
      ["fixture", "schemas", "rejects"]
      ( JObj
          [ ("fixture", maybe JNull id (field "fixture" basic)),
            ("schemas", JArr [good]),
            ( "rejects",
              JArr
                [ JObj
                    [ ("name", "legacy-expand-resolve-rejected"),
                      ("schemas", JArr [JObj [("name", "Good"), ("alg", JNum 1), ("body", JObj [("op", "fix"), ("schema", "Missing"), ("entity", "e")])]]),
                      ("term", JObj [("op", "fix"), ("schema", "Good"), ("entity", "movie:matrix")])
                    ]
                ]
            )
          ]
      )
  nowReject <- either (\e -> pure [failure "now-file" e]) (casesOf ["fixture", "schemas", "rejects"]) nowRejectFile
  pure $
    [ expect "harness/missing-cases-fails" (any isFailure missingCases) "a file without cases gave no failure",
      expect "harness/renamed-cases-fails" (any isFailure renamedCases) "a renamed cases key gave no failure",
      expect "harness/broken-own-registry-fails" (any isFailure brokenOwn) "a broken private registry fell back to the shared one",
      expect
        "harness/no-fallback-to-shared-registry"
        (any (\(_, r) -> either ("its own schemas do not build" `isInfixOf`) (const False) r) fallback)
        ("the reject did not fail for its own registry: " ++ show fallback),
      expect "harness/reject-reads-its-now" (not (any isFailure nowReject)) ("the reject ignored its now: " ++ show nowReject)
    ]
      ++ sortRail basic
      ++ idRail
      ++ loaderRails
      ++ nowRails
      ++ aliasRail
      ++ depthRail

-- | A reject that fails only at its own now: raw, the negation N hides D and
-- the read succeeds; at now = 150, N has expired, D expands through a legacy
-- body, and resolution must refuse it (no reading).
nowRejectFile :: Either String JValue
nowRejectFile = do
  let dJson =
        JObj
          [ ("timestamp", JNum 100),
            ("validFrom", JNum 100),
            ("author", "did:key:zTest"),
            ( "pointers",
              JArr
                [ JObj [("role", "movie"), ("target", JObj [("id", "m:1"), ("context", "cast")])],
                  JObj [("role", "actor"), ("target", JObj [("id", "a:1"), ("context", "films")])]
                ]
            )
          ]
  dId' <- claimsFromJson dJson >>= deltaIdHex
  let nJson =
        JObj
          [ ("timestamp", JNum 110),
            ("validFrom", JNum 110),
            ("validUntil", JNum 120),
            ("author", "did:key:zTest"),
            ("pointers", JArr [JObj [("role", "negates"), ("target", JObj [("delta", JStr (T.pack dId'))])]])
          ]
      gather = JObj [("op", "group"), ("key", "byTargetContext"), ("in", JObj [("op", "select"), ("pred", JObj [("hasPointer", JObj [("targetEntity", JObj [("var", "root")])])]), ("in", JObj [("op", "mask"), ("policy", "drop"), ("in", "input")])])]
      schema n body = JObj [("name", n), ("alg", JNum 1), ("body", body)]
  Right $
    JObj
      [ ("fixture", JObj [("deltas", JArr [JObj [("claims", dJson)], JObj [("claims", nJson)]])]),
        ("schemas", JArr [schema "Child" gather, schema "Legacy" (JObj [("op", "expand"), ("role", JObj [("exact", "actor")]), ("schema", "Child"), ("in", gather)])]),
        ( "rejects",
          JArr
            [ JObj
                [ ("name", "legacy-expand-resolve-rejected"),
                  ("now", JNum 150),
                  ("term", JObj [("op", "resolve"), ("schema", JObj [("default", JObj [("pick", JObj [("order", "lexById")])])]), ("in", JObj [("op", "fix"), ("schema", "Legacy"), ("entity", "m:1")])])
                ]
            ]
        )
      ]

-- | intersect over a rooted HView operand: the sort refusal (finding 2, issue #260).
sortRail :: JValue -> [Test]
sortRail basic = case fixtureDeltas basic of
  Left err -> [failure "intersect-hview-operand-sort" err]
  Right ds ->
    let t = TIntersect TInput (TGroup GKContext TInput)
     in [ case evalTerm emptyRegistry (EvalOpts Nothing (Just "movie:matrix")) ds t of
            Left err -> expect "intersect-hview-operand-sort" ("DSet-sort" `isInfixOf` err) ("refused for another reason: " ++ err)
            Right _ -> failure "intersect-hview-operand-sort" "accepted"
        ]

testDelta :: Double -> [Pointer] -> Delta
testDelta ts ps =
  let c = Claims ts ts Nothing "did:key:zTest" ps
   in Delta (either (error . ("test delta: " ++)) T.pack (deltaIdHex c)) c Nothing

-- | A set refuses a delta whose id does not hash its claims (finding 3).
idRail :: [Test]
idRail =
  let good = testDelta 1 [Pointer "subject" (TEntity "e:1" (Just "p"))]
      bad = good {dId = T.replicate 68 "0"}
   in [ expect "dset-refuses-wrong-id" (either (const True) (const False) (mkDSetE [bad])) "a wrong id was accepted",
        expect "dset-accepts-true-id" (either (const False) (const True) (mkDSetE [good])) "a true id was refused"
      ]

-- | The defines pointer itself names the entity, with context definition (finding 4).
loaderRails :: [Test]
loaderRails =
  let termHex = T.pack (either (const "") (encodeHex . encode) (jsonToCbor (termToJson bootstrapTerm)))
      body = [Pointer "rhizomatic.hyperschema.name" (TString "T"), Pointer "rhizomatic.hyperschema.alg" (TNumber 1), Pointer "rhizomatic.hyperschema.term" (TString termHex)]
      elsewhere = testDelta 1 ([Pointer "other" (TEntity "schema:test" (Just "definition")), Pointer "rhizomatic.hyperschema.defines" (TEntity "schema:elsewhere" (Just "definition"))] ++ body)
      wrongCtx = testDelta 2 ([Pointer "other" (TEntity "schema:test" (Just "definition")), Pointer "rhizomatic.hyperschema.defines" (TEntity "schema:test" (Just "notes"))] ++ body)
      right = testDelta 3 (Pointer "rhizomatic.hyperschema.defines" (TEntity "schema:test" (Just "definition")) : body)
      loadName ds = mkDSetE ds >>= \set -> fmap defName <$> loadDefinition HyperSchemaDef Nothing set "schema:test"
   in [ expectEq "loader/defines-elsewhere-is-absent" (loadName [elsewhere]) (Right Nothing),
        expectEq "loader/defines-wrong-context-is-absent" (loadName [wrongCtx]) (Right Nothing),
        expectEq "loader/defines-here-loads" (loadName [right]) (Right (Just "T"))
      ]

-- | A timed read refuses a non-finite now (finding 5).
nowRails :: [Test]
nowRails =
  [ case mkDSetE [testDelta 1 [Pointer "subject" (TEntity "e:1" (Just "p"))]] of
      Left err -> failure ("now-refused/" ++ label) err
      Right ds ->
        expect
          ("now-refused/" ++ label)
          (either (const True) (const False) (evalTerm emptyRegistry (EvalOpts (Just x) Nothing) ds TInput))
          "a non-finite now was accepted"
    | (label, x) <- [("nan", 0 / 0), ("plus-infinity", 1 / 0), ("minus-infinity", -1 / 0)]
  ]

-- | The reviewer's counterexample (finding 6): a reading order that holds an
-- aliased match. ERRATA-5 R11: a reading order has no alias closure, so the
-- whole-set read and the anchored read both refuse it (issue #258).
aliasRail :: [Test]
aliasRail =
  let older = testDelta 1 [Pointer "subject" (TEntity "e:1" (Just "p")), Pointer "label" (TString "older")]
      newer = testDelta 2 [Pointer "subject" (TEntity "e:1" (Just "p")), Pointer "tag" (TString "newer")]
      m1 = testDelta 3 [Pointer "rhizomatic.alias.fragment" (TString "label"), Pointer "rhizomatic.alias.slot" (TEntity "s:1" (Just "rhizomatic.alias.mappings"))]
      m2 = testDelta 4 [Pointer "rhizomatic.alias.fragment" (TString "name"), Pointer "rhizomatic.alias.slot" (TEntity "s:1" (Just "rhizomatic.alias.mappings"))]
      gather = TGroup GKContext (TSelect (PHas (PPred Nothing (Just EMRoot) Nothing Nothing Nothing Nothing)) TInput)
      order = OByPred (PHas (PPred (Just (SAliased (Aliased "name" Nothing Nothing))) Nothing Nothing Nothing Nothing Nothing)) (OByTimestamp Desc)
      t = TResolve (Schema [("p", PoPick order)] (PoPick OLexById) True) gather
   in case mkDSetE [older, newer, m1, m2] of
        Left err -> [failure "anchored/alias-reading-order" err]
        Right ds ->
          let whole = evalTerm emptyRegistry (EvalOpts Nothing (Just "e:1")) ds t
              anchored = anchoredRead emptyRegistry Nothing "e:1" ds t
              hexOf = encodeHex . encode . resultToCbor
           in [ case (whole, anchored) of
                  (Left err, Left _) ->
                    expect
                      "anchored/alias-reading-order"
                      ("aliased is not allowed in a reading order" `isInfixOf` err)
                      ("whole-set refused for another reason: " ++ err)
                  (Right w, _) -> failure "anchored/alias-reading-order" ("whole-set answered: " ++ hexOf w)
                  (_, Right a) -> failure "anchored/alias-reading-order" ("anchored read answered: " ++ hexOf (arResult a)),
                expect
                  "anchored/alias-reading-order-is-unanchored"
                  (anchorAnalysis emptyRegistry t == Unanchored "aliased")
                  ("analysis: " ++ show (anchorAnalysis emptyRegistry t))
              ]

-- | A valid acyclic chain deeper than any fixed limit (finding 7).
depthRail :: [Test]
depthRail =
  let depth = 70 :: Int
      node :: Int -> T.Text
      node i = T.pack ("n:" ++ show i)
      name :: Int -> T.Text
      name i = T.pack ("C" ++ show i)
      gather = TGroup GKContext (TSelect (PHas (PPred Nothing (Just EMRoot) Nothing Nothing Nothing Nothing)) TInput)
      body i
        | i == depth = gather
        | otherwise = TExpand (SExact "next") (SRName (name (i + 1))) Nothing gather
      schemas = [HyperSchema (name i) 1 (body i) | i <- [0 .. depth]]
      links = [testDelta (fromIntegral i) [Pointer "from" (TEntity (node i) (Just "link")), Pointer "next" (TEntity (node (i + 1)) Nothing)] | i <- [0 .. depth - 1]]
      t = TFix (SRName (name 0)) (node 0) Nothing
      hexOf = encodeHex . encode . resultToCbor
   in case (,) <$> buildRegistry schemas [] <*> mkDSetE links of
        Left err -> [failure "anchored/depth-70-chain" err]
        Right (reg, ds) -> case (evalTerm reg (EvalOpts Nothing (Just (node 0))) ds t, anchoredRead reg Nothing (node 0) ds t) of
          (Right w, Right a) -> [expectEq "anchored/depth-70-chain" (hexOf (arResult a)) (hexOf w)]
          (Left err, _) -> [failure "anchored/depth-70-chain" ("whole-set: " ++ err)]
          (_, Left err) -> [failure "anchored/depth-70-chain" err]

-- The verified set constructor (finding 3).
mkDSetE :: [Delta] -> Either String DSet
mkDSetE = mkDSet
