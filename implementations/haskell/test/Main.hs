{-# LANGUAGE OverloadedStrings #-}

module Main where

import qualified Data.ByteString.Char8 as BC
import qualified Data.List
import qualified Data.Text as T
import EvalTests (l1Suites)
import Harness
import Rhizomatic.Blake3 (blake3)
import Rhizomatic.Cbor (Item (..), decode, encode)
import Rhizomatic.Delta (Claims (..), Pointer (..), Target (..), canonicalBytes, deltaIdHex)
import Rhizomatic.Ed25519 (derivePublicKey)
import Rhizomatic.Hex (decodeHex, encodeHex)
import Rhizomatic.Json (JValue (..), parseJson)
import Rhizomatic.Pack (PackedDelta (..), buildPack, packIdHex, unpackPack)
import Rhizomatic.Profile (claimsFromJson)
import Rhizomatic.SetDigest (setDigestHex)
import Rhizomatic.Signer (signDelta, verifyDelta)

main :: IO ()
main =
  runSuites $
    [ ("json-parser", pure jsonParserTests),
      ("cbor-primitives", cborPrimitiveTests),
      ("cbor-nesting", cborNestingTests),
      ("cbor-invalid-length", cborInvalidLengthTests),
      ("blake3-known-answers", pure blake3Tests),
      ("boundary", pure boundaryTests),
      ("deltas", deltaFileTests "l0-delta/deltas.json"),
      ("deltas-bytes", deltaFileTests "l0-delta/deltas-bytes.json"),
      ("deltas-text", deltaFileTests "l0-delta/deltas-text.json"),
      ("deltas-text-decode", deltaDecodeTests "l0-delta/deltas-text.json"),
      ("deltas-invalid", deltasInvalidTests),
      ("keys", keysTests),
      ("deltas-signed", deltasSignedTests),
      ("deltas-sig-edge", sigEdgeTests),
      ("set-digest", setDigestTests),
      ("pack", packTests "l0-pack/pack.json"),
      ("pack-bytes", packTests "l0-pack/pack-bytes.json"),
      ("pack-far-timestamp", packTests "l0-pack/pack-far-timestamp.json"),
      ("pack-invalid-index", packInvalidIndexTests)
    ]
      ++ l1Suites

-- set-digest.json (D10): ids of the deltas.json set, plus the pinned digest.
setDigestTests :: IO [Test]
setDigestTests = do
  JObj fields <- loadVectors "l0-delta/set-digest.json"
  JArr deltaCases <- loadVectors "l0-delta/deltas.json"
  let idVals = case lookup "ids" fields of
        Just (JArr xs) -> xs
        _ -> error "set-digest.json: ids missing"
      digestT = case lookup "digest" fields of
        Just (JStr t) -> t
        _ -> error "set-digest.json: digest missing"
      pinnedIds = [T.unpack t | JStr t <- idVals]
      computedIds =
        [ either (\e -> "ERROR: " ++ e) id (claimsFromJson claimsJson >>= deltaIdHex)
          | JObj f <- deltaCases,
            Just claimsJson <- [lookup "claims" f]
        ]
  pure
    [ expectEq "ids-match-deltas-json" (Data.List.sort computedIds) pinnedIds,
      expectEq "digest" (setDigestHex computedIds) (T.unpack digestT),
      expectEq "digest-order-independent" (setDigestHex (reverse computedIds)) (T.unpack digestT),
      expectEq "digest-dedup" (setDigestHex (computedIds ++ computedIds)) (T.unpack digestT)
    ]

-- l0-pack: build must reproduce the pinned pack bytes and packId; unpack must
-- round-trip to the same delta set (ids and sigs), fsck-verified.
packTests :: String -> IO [Test]
packTests file = do
  JObj fields <- loadVectors file
  let deltaVals = case lookup "deltas" fields of
        Just (JArr xs) -> xs
        _ -> error (file ++ ": deltas missing")
      packHexT = case lookup "packHex" fields of
        Just (JStr t) -> t
        _ -> error (file ++ ": packHex missing")
      packIdT = case lookup "packId" fields of
        Just (JStr t) -> t
        _ -> error (file ++ ": packId missing")
  case mapM packedFromJson deltaVals of
    Left err -> pure [failure "parse-deltas" err]
    Right pds ->
      case buildPack pds of
        Left err -> pure [failure "build" err]
        Right packBytes -> do
          let wantKeys pdList = Data.List.sort [(either error id (deltaIdHex (pdClaims pd)), pdSig pd) | pd <- pdList]
          pure
            [ expectEq "pack-bytes" (encodeHex packBytes) (T.unpack packHexT),
              expectEq "pack-id" (packIdHex packBytes) (T.unpack packIdT),
              case decodeHex (T.unpack packHexT) of
                Left err -> failure "unpack" err
                Right pinnedBytes ->
                  case unpackPack pinnedBytes of
                    Left err -> failure "unpack" err
                    Right unpacked -> expectEq "round-trip-set" (wantKeys unpacked) (wantKeys pds)
            ]
  where
    packedFromJson (JObj f) = do
      claimsJson <- maybe (Left "delta entry missing claims") Right (lookup "claims" f)
      claims <- claimsFromJson claimsJson
      sig <- case lookup "sig" f of
        Nothing -> Right Nothing
        Just (JStr s) -> Right (Just s)
        Just _ -> Left "sig must be a string"
      Right (PackedDelta claims sig)
    packedFromJson _ = Left "delta entry is not an object"

packInvalidIndexTests :: IO [Test]
packInvalidIndexTests = do
  JObj fields <- loadVectors "l0-pack/invalid-index.json"
  case lookup "cases" fields of
    Just (JArr cases) -> pure (map invalidIndexCase cases)
    _ -> pure [failure "pack-invalid-index" "cases missing"]

invalidIndexCase :: JValue -> Test
invalidIndexCase (JObj fields) =
  case (lookup "name" fields, lookup "hex" fields) of
    (Just (JStr name), Just (JStr hexT)) ->
      let result = decodeHex (T.unpack hexT) >>= unpackPack
       in expectEq (T.unpack name) (either (const True) (const False) result) True
    _ -> failure "pack-invalid-index" "malformed vector entry"
invalidIndexCase _ = failure "pack-invalid-index" "vector entry is not an object"

-- keys.json: derive each public key from its seed and match the pinned bytes.
keysTests :: IO [Test]
keysTests = do
  JArr keys <- loadVectors "keys/keys.json"
  pure (map keyCase keys)
  where
    keyCase (JObj fields) =
      case (lookup "keyId" fields, lookup "seedHex" fields, lookup "publicKeyHex" fields, lookup "author" fields) of
        (Just (JStr kid), Just (JStr seedT), Just (JStr pubT), Just (JStr authorT)) ->
          let n = T.unpack kid
           in case decodeHex (T.unpack seedT) of
                Left err -> failure n err
                Right seed ->
                  let pubHex = encodeHex (derivePublicKey seed)
                   in ( n,
                        if pubHex == T.unpack pubT && T.unpack authorT == "ed25519:" ++ pubHex
                          then Right ()
                          else Left ("derived " ++ pubHex ++ ", pinned " ++ T.unpack pubT)
                      )
        _ -> failure "key-case" "malformed vector entry"
    keyCase _ = failure "key-case" "vector entry is not an object"

-- deltas-signed.json: canonical bytes and id as usual, then *reproduce* the
-- pinned deterministic signature bytes from the named key, then verify.
deltasSignedTests :: IO [Test]
deltasSignedTests = do
  JArr keys <- loadVectors "keys/keys.json"
  let seeds = [(kid, seedT) | JObj f <- keys, Just (JStr kid) <- [lookup "keyId" f], Just (JStr seedT) <- [lookup "seedHex" f]]
  JArr cases <- loadVectors "l0-delta/deltas-signed.json"
  pure (concatMap (signedCase seeds) cases)
  where
    signedCase seeds (JObj fields) =
      case (lookup "name" fields, lookup "keyId" fields, lookup "claims" fields, lookup "canonicalCborHex" fields, lookup "id" fields, lookup "sig" fields) of
        (Just (JStr nameT), Just (JStr kid), Just claimsJson, Just (JStr hexT), Just (JStr idT), Just (JStr sigT)) ->
          let n = T.unpack nameT
           in case (claimsFromJson claimsJson, lookup kid seeds) of
                (Left err, _) -> [failure n ("claims rejected: " ++ err)]
                (_, Nothing) -> [failure n ("unknown keyId " ++ T.unpack kid)]
                (Right claims, Just seedT) ->
                  case decodeHex (T.unpack seedT) of
                    Left err -> [failure n err]
                    Right seed ->
                      [ expectEq (n ++ "/canonical-bytes") (encodeHex <$> canonicalBytes claims) (Right (T.unpack hexT)),
                        expectEq (n ++ "/id") (deltaIdHex claims) (Right (T.unpack idT)),
                        expectEq (n ++ "/sig-reproduced") (signDelta seed claims) (Right (T.unpack sigT)),
                        expectEq (n ++ "/verifies") (verifyDelta claims (T.unpack idT) (T.unpack sigT)) (Right True)
                      ]
        _ -> [failure "signed-case" "malformed vector entry"]
    signedCase _ _ = [failure "signed-case" "vector entry is not an object"]

-- deltas-sig-edge.json: the §5.1 strict criterion, clause by clause.
sigEdgeTests :: IO [Test]
sigEdgeTests = do
  JArr cases <- loadVectors "l0-delta/deltas-sig-edge.json"
  pure (map edgeCase cases)
  where
    edgeCase (JObj fields) =
      case (lookup "name" fields, lookup "claims" fields, lookup "id" fields, lookup "sig" fields, lookup "verdict" fields) of
        (Just (JStr nameT), Just claimsJson, Just (JStr idT), Just (JStr sigT), Just (JStr verdictT)) ->
          let n = T.unpack nameT
              want = verdictT == "verified"
           in case claimsFromJson claimsJson of
                Left err -> failure n ("claims rejected: " ++ err)
                Right claims ->
                  case verifyDelta claims (T.unpack idT) (T.unpack sigT) of
                    Left err -> failure n ("verification errored: " ++ err)
                    Right got ->
                      ( n,
                        if got == want
                          then Right ()
                          else Left ("verdict " ++ show got ++ ", vector pins " ++ show want)
                      )
        _ -> failure "sig-edge-case" "malformed vector entry"
    edgeCase _ = failure "sig-edge-case" "vector entry is not an object"

-- BLAKE3 known answers (input = the reference suite's repeating 0..250 byte
-- pattern; digests cross-checked against the official blake3 implementation),
-- so a subtle compression/tree bug fails here instead of as a baffling id
-- mismatch. Lengths chosen to hit: empty, single block, partial/full/overfull
-- chunk, balanced and unbalanced trees, and a 100-chunk tree.
blake3Tests :: [Test]
blake3Tests =
  [ known 0 "af1349b9f5f9a1a6a0404dea36dcc9499bcb25c9adc112b7cc9a93cae41f3262",
    known 1 "2d3adedff11b61f14c886e35afa036736dcd87a74d27b5c1510225d0f592e213",
    known 1023 "10108970eeda3eb932baac1428c7a2163b0e924c9a9e25b35bba72b28f70bd11",
    known 1024 "42214739f095a406f3fc83deb889744ac00df831c10daa55189b5d121c855af7",
    known 1025 "d00278ae47eb27b34faecf67b4fe263f82d5412916c1ffd97c8cb7fb814b8444",
    known 2048 "e776b6028c7cd22a4d0ba182a8bf62205d2ef576467e838ed6f2529b85fba24a",
    known 3072 "b98cb0ff3623be03326b373de6b9095218513e64f1ee2edd2525c7ad1e5cffd2",
    known 4096 "015094013f57a5277b59d8475c0501042c0b642e531b0a1c8f58d2163229e969",
    known 5001 "5404586088ac669a4333507f97a093197d16972d09ac2764a9a20542322104fa",
    known 8192 "aae792484c8efe4f19e2ca7d371d8c467ffb10748d8a5a1ae579948f718a2a63",
    known 102400 "bc3e3d41a1146b069abffad3c0d44860cf664390afce4d9661f7902e7943e085"
  ]
  where
    pattern n = BC.pack (map (toEnum . (`mod` 251)) [0 .. n - 1])
    known n want = expectEq ("blake3-len-" ++ show n) (encodeHex (blake3 (pattern n))) want

-- Host-boundary policies a JSON file cannot express (vectors/README.md §3).
boundaryTests :: [Test]
boundaryTests =
  [ -- D16: byte-honest strings — both spellings admitted, as two distinct claims
    expect
      "byte-honest-spellings-distinct"
      ( let mk r = deltaIdHex (Claims 0 0 Nothing "a" [Pointer r (TBool True)])
         in case (mk "caf\x00e9", mk "cafe\x0301") of
              (Right a, Right b) -> a /= b
              _ -> False
      )
      "decomposed spelling rejected or spellings collided",
    -- D14: native integer terms cannot reach claim construction in this
    -- witness — the claims number type is Double; there is no Integer
    -- constructor. The profile half (integer token = float spelling) is
    -- pinned by the number-integer-spelling vector in deltas.json.
    ok "d14-native-int-unrepresentable-by-construction"
  ]

deltaFileTests :: String -> IO [Test]
deltaFileTests file = do
  JArr cases <- loadVectors file
  pure (concatMap deltaCase cases)

deltaCase :: JValue -> [Test]
deltaCase (JObj fields) =
  case (lookup "name" fields, lookup "claims" fields, lookup "canonicalCborHex" fields, lookup "id" fields) of
    (Just (JStr nameT), Just claimsJson, Just (JStr hexT), Just (JStr idT)) ->
      let n = T.unpack nameT
       in case claimsFromJson claimsJson of
            Left err -> [failure n ("claims rejected: " ++ err)]
            Right claims ->
              [ expectEq (n ++ "/canonical-bytes") (encodeHex <$> canonicalBytes claims) (Right (T.unpack hexT)),
                expectEq (n ++ "/id") (deltaIdHex claims) (Right (T.unpack idT))
              ]
    _ -> [failure "delta-case" "malformed vector entry"]
deltaCase _ = [failure "delta-case" "vector entry is not an object"]

-- deltas-text.json (ERRATA D18, issue #215): the pinned bytes decode and encode back
-- unchanged, so a leading U+FEFF of a text string survives the decoder.
deltaDecodeTests :: String -> IO [Test]
deltaDecodeTests file = do
  JArr cases <- loadVectors file
  pure (bomCase : map decodeCase cases)
  where
    -- 0x66, then EF BB BF 74 61 67: the text string "\xFEFFtag".
    bomCase = expectEq "leading-bom-kept" (decodeHex "66efbbbf746167" >>= decode) (Right (TStr "\xFEFFtag"))
    decodeCase (JObj fields) =
      case (lookup "name" fields, lookup "canonicalCborHex" fields) of
        (Just (JStr nameT), Just (JStr hexT)) ->
          let hexS = T.unpack hexT
           in expectEq (T.unpack nameT ++ "/decode-round-trip") (encodeHex . encode <$> (decodeHex hexS >>= decode)) (Right hexS)
        _ -> failure "decode-case" "malformed vector entry"
    decodeCase _ = failure "decode-case" "vector entry is not an object"

deltasInvalidTests :: IO [Test]
deltasInvalidTests = do
  JArr cases <- loadVectors "l0-delta/deltas-invalid.json"
  pure (map invalidCase cases)
  where
    invalidCase (JObj fields) =
      case (lookup "name" fields, lookup "claims" fields) of
        (Just (JStr nameT), Just claimsJson) ->
          let n = T.unpack nameT
           in case claimsFromJson claimsJson of
                Left _ -> ok n
                Right _ -> failure n "malformed claims were accepted"
        _ -> failure "invalid-case" "malformed vector entry"
    invalidCase _ = failure "invalid-case" "vector entry is not an object"

-- vectors/README.md: before anything else, test the JSON parser directly.
jsonParserTests :: [Test]
jsonParserTests =
  [ expectEq "f16-min-subnormal-is-2^-24" (parseJson "5.960464477539063e-8") (Right (JNum (2 ** (-24)))),
    expectEq "integer-spelling" (parseJson "42") (Right (JNum 42.0)),
    expectEq "point-one-correctly-rounded" (parseJson "0.1") (Right (JNum 0.1))
  ]

cborPrimitiveTests :: IO [Test]
cborPrimitiveTests = do
  JArr cases <- loadVectors "l0-delta/cbor-primitives.json"
  pure (concatMap primitiveCase cases)

cborNestingTests :: IO [Test]
cborNestingTests = do
  JArr cases <- loadVectors "l0-delta/cbor-nesting.json"
  pure (map nestingCase cases)

cborInvalidLengthTests :: IO [Test]
cborInvalidLengthTests = do
  JArr cases <- loadVectors "l0-delta/cbor-invalid-length.json"
  pure (map invalidLengthCase cases)

invalidLengthCase :: JValue -> Test
invalidLengthCase (JObj fields) =
  case (lookup "name" fields, lookup "hex" fields) of
    (Just (JStr name), Just (JStr hexT)) ->
      let result = decodeHex (T.unpack hexT) >>= decode
       in expectEq (T.unpack name) (either (const True) (const False) result) True
    _ -> failure "cbor-invalid-length" "malformed vector entry"
invalidLengthCase _ = failure "cbor-invalid-length" "vector entry is not an object"

nestingCase :: JValue -> Test
nestingCase (JObj fields) =
  case (lookup "name" fields, lookup "prefixHex" fields, lookup "repeat" fields, lookup "suffixHex" fields, lookup "expected" fields) of
    (Just (JStr name), Just (JStr prefix), Just (JNum count), Just (JStr suffix), Just (JStr expected)) ->
      let hex = concat (replicate (round count) (T.unpack prefix)) ++ T.unpack suffix
          result = decodeHex hex >>= decode
       in if expected == "valid"
            then expectEq (T.unpack name) (either (const False) (const True) result) True
            else expectEq (T.unpack name) result (Left "cbor: nesting depth exceeded")
    _ -> failure "cbor-nesting" "malformed vector entry"
nestingCase _ = failure "cbor-nesting" "vector entry is not an object"

primitiveCase :: JValue -> [Test]
primitiveCase (JObj fields) =
  case (lookup "name" fields, lookup "kind" fields, lookup "value" fields, lookup "hex" fields) of
    (Just (JStr name), Just (JStr kind), Just value, Just (JStr hexT)) ->
      let n = T.unpack name
          hex = T.unpack hexT
       in case itemFor (T.unpack kind) value of
            Left err -> [failure n err]
            Right item ->
              let bytes = encode item
               in [ expectEq (n ++ "/encode") (encodeHex bytes) hex,
                    expectEq (n ++ "/decode") (either Left (Right . encode) (decodeHexed hex)) (Right bytes)
                  ]
    _ -> [failure "primitive-case" "malformed vector entry"]
  where
    decodeHexed hex = decodeHex hex >>= decode
primitiveCase _ = [failure "primitive-case" "vector entry is not an object"]

itemFor :: String -> JValue -> Either String Item
itemFor "float" (JNum d) = Right (Num d)
itemFor "tstr" (JStr t) = Right (TStr t)
itemFor "bool" (JBool b) = Right (Bool' b)
itemFor "bstr" (JStr hexT) = BStr <$> decodeHex (T.unpack hexT)
itemFor kind v = Left ("unhandled primitive kind " ++ kind ++ " / " ++ show v)
