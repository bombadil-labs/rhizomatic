package jsonstrict

import (
	"math"
	"strings"
	"testing"
)

// vectors/README.md: test the parser directly before anything else. The token must give
// exactly 2^-24 (SPEC-1 §4.2, correctly rounded parsing).
func TestCorrectlyRounded(t *testing.T) {
	cases := map[string]float64{
		"5.960464477539063e-8": math.Ldexp(1, -24),
		"0.1":                  0.1,
		"9007199254740993":     9007199254740992, // ties to even (GUESSES.md, G3)
		"1e-400":               0,                // underflow rounds to zero (G4)
		"-0":                   math.Copysign(0, -1),
	}
	for token, want := range cases {
		v, err := Parse([]byte(token))
		if err != nil {
			t.Fatalf("%s: %v", token, err)
		}
		got := v.(float64)
		if math.Float64bits(got) != math.Float64bits(want) {
			t.Errorf("%s: got %v, want %v", token, got, want)
		}
	}
}

func TestRefusals(t *testing.T) {
	bad := []string{
		`{"a":1,"a":2}`, // G1
		`"\ud800"`,      // G2
		`"\udc00"`,      // G2
		"\"\xff\"",      // G2: invalid UTF-8
		`1e400`,         // G4
		`-1e400`,        // G4
		`01`, `1.`, `.5`, `+1`, `1e`, `NaN`, `Infinity`,
		`[1,]`, `{"a":1,}`, `1 2`, `"a` + "\n" + `"`,
		strings.Repeat("[", maxDepth+2) + strings.Repeat("]", maxDepth+2), // G5
	}
	for _, s := range bad {
		if _, err := Parse([]byte(s)); err == nil {
			t.Errorf("accepted %q", s)
		}
	}
}

func TestAccepts(t *testing.T) {
	v, err := Parse([]byte(` {"b":[true,false,null,"é𝒪"],"a":-1.5e2} `))
	if err != nil {
		t.Fatal(err)
	}
	o := v.(*Object)
	if o.Keys[0] != "b" || o.Keys[1] != "a" {
		t.Fatalf("key order lost: %v", o.Keys)
	}
	arr := o.Values["b"].([]any)
	if arr[2] != nil || arr[3].(string) != "é\U0001D4AA" {
		t.Fatalf("bad array %v", arr)
	}
	if o.Values["a"].(float64) != -150 {
		t.Fatal("bad number")
	}
}
