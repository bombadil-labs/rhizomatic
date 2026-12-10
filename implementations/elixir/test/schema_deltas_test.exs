defmodule Rhizomatic.SchemaDeltasTest do
  use ExUnit.Case, async: true

  alias Rhizomatic.{SchemaDeltas, Term, Vectors}
  alias Rhizomatic.EvalVectors, as: V

  @file_json V.load!("schema-deltas.json")

  # The file names schemas and a fixture that live in eval-expand.json
  # (GUESSES G34).
  @expand V.load!("eval-expand.json")

  test "bootstrap: rhizomatic.HyperSchemaSchema term bytes and hash" do
    b = @file_json["bootstrap"]
    assert b["name"] == SchemaDeltas.hyperschema_schema_name()
    assert b["termJson"] == SchemaDeltas.bootstrap_json()
    assert {:ok, _} = Term.parse(b["termJson"])
    bytes = b["termJson"] |> Term.json_to_cbor() |> Rhizomatic.Cbor.encode()
    assert Vectors.hex(bytes) == b["canonicalCborHex"]
    assert Term.hash(b["termJson"]) == b["termHash"]
  end

  test "schemaSchema: rhizomatic.SchemaSchema reuses the gather idiom" do
    s = @file_json["schemaSchema"]
    assert s["name"] == SchemaDeltas.schema_schema_name()
    assert Term.hash(SchemaDeltas.bootstrap_json()) == s["termHash"]
  end

  test "termHashes: each named body of eval-expand.json" do
    bodies = Map.new(@expand["schemas"], &{&1["name"], &1["body"]})

    for t <- @file_json["termHashes"] do
      assert Term.hash(Map.fetch!(bodies, t["name"])) == t["termHash"], t["name"]
    end
  end

  test "published: loadHyperSchema round-trips the definition delta" do
    p = @file_json["published"]
    d = V.delta!(%{"id" => p["deltaId"], "claims" => p["claims"], "name" => "published"})
    assert {:ok, loaded} = SchemaDeltas.load_hyperschema([d], p["schemaEntity"])
    assert loaded.hash == p["expectedTermHash"]
    assert Term.hash(loaded.json) == p["expectedTermHash"]
    assert loaded.name == "MovieWithCast"
  end

  test "publishedSchema: loadSchema round-trips the definition delta" do
    p = @file_json["publishedSchema"]
    d = V.delta!(%{"id" => p["deltaId"], "claims" => p["claims"], "name" => "publishedSchema"})
    assert {:ok, loaded} = SchemaDeltas.load_schema([d], p["schemaEntity"])

    assert loaded.json |> Term.json_to_cbor() |> Rhizomatic.Cbor.encode() |> Vectors.hex() ==
             p["expectedSchemaHex"]

    # The blob is the Schema without name and alg (GUESSES G20).
    bytes =
      p["schemaJson"] |> Term.schema_body() |> Term.json_to_cbor() |> Rhizomatic.Cbor.encode()

    assert Vectors.hex(bytes) == p["expectedSchemaHex"]
    assert loaded.name == p["schemaJson"]["name"]
  end

  test "pinnedRef: fix through {pinned: hash} over the eval-expand registry" do
    c = @file_json["pinnedRef"]
    deltas = V.deltas!(@expand["fixture"])
    reg = V.registry!(@expand)
    assert V.run!(c, deltas, registry: reg) == c["expectedCanonicalHex"]
    named = %{"op" => "fix", "schema" => "MovieBasic", "entity" => c["term"]["entity"]}
    assert V.run!(%{"term" => named}, deltas, registry: reg) == c["expectedCanonicalHex"]
  end
end
