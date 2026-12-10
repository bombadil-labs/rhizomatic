package blake3

import (
	"encoding/hex"
	"encoding/json"
	"os"
	"testing"
)

// The official BLAKE3 test vectors: 35 input lengths from 0 to 102400 bytes.
func TestOfficialVectors(t *testing.T) {
	raw, err := os.ReadFile("testdata/official_hash_vectors.json")
	if err != nil {
		t.Fatal(err)
	}
	var file struct {
		Cases []struct {
			InputLen int    `json:"input_len"`
			Hash     string `json:"hash"`
		} `json:"cases"`
	}
	if err := json.Unmarshal(raw, &file); err != nil {
		t.Fatal(err)
	}
	if len(file.Cases) != 35 {
		t.Fatalf("want 35 official cases, have %d", len(file.Cases))
	}
	for _, c := range file.Cases {
		input := make([]byte, c.InputLen)
		for i := range input {
			input[i] = byte(i % 251)
		}
		sum := Sum256(input)
		if got := hex.EncodeToString(sum[:]); got != c.Hash {
			t.Errorf("input_len %d: got %s, want %s", c.InputLen, got, c.Hash)
		}
	}
}
