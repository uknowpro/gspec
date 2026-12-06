//go:build !windows

package main

import (
	"context"
	"os/exec"
)

func quietAudioCommand(ctx context.Context, path string, args ...string) *exec.Cmd {
	return exec.CommandContext(ctx, path, args...)
}
