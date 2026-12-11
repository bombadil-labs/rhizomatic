// Package blake3 implements the BLAKE3 hash function in its default mode with a 32-byte
// output. It is written from the BLAKE3 specification (the paper, section 2, and the
// reference code in its appendix). Go's standard library has no BLAKE3.
//
// The code favours clarity over speed: one compression function, no SIMD, no streaming.
package blake3

import "encoding/binary"

const (
	blockLen = 64
	chunkLen = 1024

	flagChunkStart = 1 << 0
	flagChunkEnd   = 1 << 1
	flagParent     = 1 << 2
	flagRoot       = 1 << 3
)

// iv is the initialization vector: the same eight words as SHA-256.
var iv = [8]uint32{
	0x6A09E667, 0xBB67AE85, 0x3C6EF372, 0xA54FF53A,
	0x510E527F, 0x9B05688C, 0x1F83D9AB, 0x5BE0CD19,
}

// msgPermutation is applied to the message words after each round.
var msgPermutation = [16]int{2, 6, 3, 10, 7, 0, 4, 13, 1, 11, 12, 5, 9, 14, 15, 8}

func rotr(x uint32, n uint) uint32 { return x>>n | x<<(32-n) }

func g(s *[16]uint32, a, b, c, d int, mx, my uint32) {
	s[a] = s[a] + s[b] + mx
	s[d] = rotr(s[d]^s[a], 16)
	s[c] = s[c] + s[d]
	s[b] = rotr(s[b]^s[c], 12)
	s[a] = s[a] + s[b] + my
	s[d] = rotr(s[d]^s[a], 8)
	s[c] = s[c] + s[d]
	s[b] = rotr(s[b]^s[c], 7)
}

func round(s *[16]uint32, m *[16]uint32) {
	// Columns.
	g(s, 0, 4, 8, 12, m[0], m[1])
	g(s, 1, 5, 9, 13, m[2], m[3])
	g(s, 2, 6, 10, 14, m[4], m[5])
	g(s, 3, 7, 11, 15, m[6], m[7])
	// Diagonals.
	g(s, 0, 5, 10, 15, m[8], m[9])
	g(s, 1, 6, 11, 12, m[10], m[11])
	g(s, 2, 7, 8, 13, m[12], m[13])
	g(s, 3, 4, 9, 14, m[14], m[15])
}

// compress is the BLAKE3 compression function. It returns the full 16-word state.
func compress(cv *[8]uint32, block *[16]uint32, counter uint64, blockLength uint32, flags uint32) [16]uint32 {
	s := [16]uint32{
		cv[0], cv[1], cv[2], cv[3], cv[4], cv[5], cv[6], cv[7],
		iv[0], iv[1], iv[2], iv[3],
		uint32(counter), uint32(counter >> 32), blockLength, flags,
	}
	m := *block
	for r := 0; r < 7; r++ {
		round(&s, &m)
		if r < 6 {
			var p [16]uint32
			for i := range p {
				p[i] = m[msgPermutation[i]]
			}
			m = p
		}
	}
	for i := 0; i < 8; i++ {
		s[i] ^= s[i+8]
		s[i+8] ^= cv[i]
	}
	return s
}

// node is a compression that has not run yet. The caller decides whether it is the root.
type node struct {
	cv       [8]uint32
	block    [16]uint32
	counter  uint64
	blockLen uint32
	flags    uint32
}

func (n *node) chainingValue() [8]uint32 {
	s := compress(&n.cv, &n.block, n.counter, n.blockLen, n.flags)
	var out [8]uint32
	copy(out[:], s[:8])
	return out
}

func wordsFromBlock(b []byte) [16]uint32 {
	var padded [blockLen]byte
	copy(padded[:], b)
	var w [16]uint32
	for i := range w {
		w[i] = binary.LittleEndian.Uint32(padded[4*i:])
	}
	return w
}

// chunkNode compresses all blocks of one chunk but the last, and returns the last as a node.
func chunkNode(chunk []byte, chunkCounter uint64) node {
	cv := iv
	flags := uint32(flagChunkStart)
	for len(chunk) > blockLen {
		block := wordsFromBlock(chunk[:blockLen])
		s := compress(&cv, &block, chunkCounter, blockLen, flags)
		copy(cv[:], s[:8])
		flags = 0
		chunk = chunk[blockLen:]
	}
	return node{
		cv:       cv,
		block:    wordsFromBlock(chunk),
		counter:  chunkCounter,
		blockLen: uint32(len(chunk)),
		flags:    flags | flagChunkEnd,
	}
}

func parentNode(left, right [8]uint32) node {
	var block [16]uint32
	copy(block[:8], left[:])
	copy(block[8:], right[:])
	return node{cv: iv, block: block, counter: 0, blockLen: blockLen, flags: flagParent}
}

// Sum256 returns the 32-byte BLAKE3 hash of data.
func Sum256(data []byte) [32]byte {
	// The stack holds the chaining values of completed subtrees, largest first.
	var stack [][8]uint32
	var chunkCounter uint64
	for len(data) > chunkLen {
		n := chunkNode(data[:chunkLen], chunkCounter)
		cv := n.chainingValue()
		chunkCounter++
		// A completed chunk merges with each completed subtree of the same size.
		for total := chunkCounter; total&1 == 0; total >>= 1 {
			left := stack[len(stack)-1]
			stack = stack[:len(stack)-1]
			p := parentNode(left, cv)
			cv = p.chainingValue()
		}
		stack = append(stack, cv)
		data = data[chunkLen:]
	}
	// The last chunk (possibly empty, possibly full) is never finished early: it may be the root.
	out := chunkNode(data, chunkCounter)
	for i := len(stack) - 1; i >= 0; i-- {
		out = parentNode(stack[i], out.chainingValue())
	}
	s := compress(&out.cv, &out.block, 0, out.blockLen, out.flags|flagRoot)
	var sum [32]byte
	for i := 0; i < 8; i++ {
		binary.LittleEndian.PutUint32(sum[4*i:], s[i])
	}
	return sum
}
