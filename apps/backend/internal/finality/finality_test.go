package finality

import (
	"testing"
	"time"
)

var deposit = Block{Number: 47889653, Time: 1791547594}

func behind(blocks uint64) Block {
	return Block{Number: deposit.Number - blocks, Time: deposit.Time - 2*blocks}
}

func TestProgressOf(t *testing.T) {
	tests := []struct {
		name      string
		finalized Block
		want      Progress
	}{
		{"finalized 461 blocks behind", behind(461), Progress{BlocksLeft: 461, TimeLeft: 922 * time.Second}},
		{"one block left", behind(1), Progress{BlocksLeft: 1, TimeLeft: 2 * time.Second}},
		{"finalized passes the deposit block", Block{Number: deposit.Number + 50, Time: deposit.Time + 100}, Progress{}},
		{"same second, block not final", Block{Number: deposit.Number - 3, Time: deposit.Time}, Progress{BlocksLeft: 3}},
		{"finalized equals latest", deposit, Progress{}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := ProgressOf(deposit, tt.finalized)
			if got != tt.want {
				t.Fatalf("got %+v, want %+v", got, tt.want)
			}
			if got.Final() != (tt.finalized.Number >= deposit.Number) {
				t.Fatalf("Final() = %v with finalized #%d, deposit #%d", got.Final(), tt.finalized.Number, deposit.Number)
			}
		})
	}
}

func TestABatchHeadCountsTimeNotBlocks(t *testing.T) {
	// The head sits at safe, 600 s behind the last scanned block; the deposit was mined 60 s before it.
	head := BatchHead(Block{Number: 1_000, Time: 10_000}, 10_600)
	got := ProgressOf(Block{Number: 3_400, Time: 10_540}, head)
	if got.BlocksLeft != 0 || got.TimeLeft != 180*time.Second {
		t.Fatalf("progress %+v; want no block count and 180 s left", got)
	}
	if got := ProgressOf(Block{Number: 900, Time: 9_900}, head); got != (Progress{}) {
		t.Fatalf("a deposit the head passed: %+v; want none left", got)
	}
}
