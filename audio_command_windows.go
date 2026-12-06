package main

import (
	"context"
	"os/exec"
	"syscall"
)

func quietAudioCommand(ctx context.Context, path string, args ...string) *exec.Cmd {
	command := exec.CommandContext(ctx, path, args...)
	command.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	return command
}
