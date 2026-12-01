// Package finality tells how far a deposit is from confirmed against the chain's confirmed head, not a block count.
package finality

import "time"

type Block struct {
	Number uint64
	Time   uint64 // Unix seconds
	Batch  bool   // a head that confirms a whole Arbitrum batch at once: progress counts time, not blocks
}

// Progress is what is left until a deposit's block is confirmed. Both fields are 0 once it is.
type Progress struct {
	BlocksLeft uint64
	TimeLeft   time.Duration
}

// Final says nothing against a batch head, where blocks are not counted.
func (p Progress) Final() bool {
	return p.BlocksLeft == 0
}

// BatchDelay is about how long an Arbitrum block takes until its batch has 12 Ethereum confirmations: 3-4 minutes
// measured on Arbitrum One on 2026-12-01 (D-45).
const BatchDelay = 4 * time.Minute

// BatchHead is where an arbitrum_batch head is expected by the chain time latest. Its head waits at safe, 8-14 minutes
// behind, then jumps to a block once its batch is confirmed, so time left counts down from BatchDelay after the block.
func BatchHead(head Block, latest uint64) Block {
	if delay := uint64(BatchDelay / time.Second); latest > delay {
		head.Time = max(head.Time, latest-delay)
	}
	head.Batch = true
	return head
}

// ProgressOf: time left is the chain time the confirmed head must still cover, an estimate recomputed each poll.
func ProgressOf(deposit, finalized Block) Progress {
	if finalized.Number >= deposit.Number {
		return Progress{}
	}
	p := Progress{BlocksLeft: deposit.Number - finalized.Number}
	if finalized.Batch {
		p.BlocksLeft = 0
	}
	if deposit.Time > finalized.Time {
		p.TimeLeft = time.Duration(deposit.Time-finalized.Time) * time.Second
	}
	return p
}
