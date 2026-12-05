package main

import (
	"bytes"
	"encoding/json"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"testing"
)

func TestMain(m *testing.M) {
	if os.Getenv("GSPEC_TEST_SPRITE_TOOL") == "1" && len(os.Args) == 5 && os.Args[1] == "cutout" && os.Args[3] == "--out" {
		data, err := os.ReadFile(os.Args[2])
		if err != nil || os.WriteFile(os.Args[4], data, 0o600) != nil {
			os.Exit(1)
		}
		os.Exit(0)
	}
	os.Exit(m.Run())
}

func TestSpriteToolUsesOnlyDeclaredOperations(t *testing.T) {
	args, err := spriteToolArgs(spriteToolRequest{Mode: "generate", Provider: "grok", Prompt: "Original cyan effect"})
	want := []string{"gen", "--provider", "grok", "--prompt-file", "prompt.txt", "--out", "result.png", "--transparent"}
	if err != nil || !reflect.DeepEqual(args, want) {
		t.Fatalf("generation command = %v, %v", args, err)
	}
	for _, req := range []spriteToolRequest{
		{Mode: "generate", Prompt: "spark"},
		{Mode: "generate", Provider: "grok --out other.png", Prompt: "spark"},
		{Mode: "cutout", Image: []byte("not a PNG")},
		{Mode: "unknown"},
	} {
		if _, err := spriteToolArgs(req); err == nil {
			t.Fatalf("accepted invalid request: %v", req)
		}
	}
}

func TestSpriteToolLocalRoundTrip(t *testing.T) {
	t.Setenv("GSPEC_TEST_SPRITE_TOOL", "1")
	tool, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	project := &project{spriteGen: tool}
	var imageData bytes.Buffer
	if err := png.Encode(&imageData, image.NewRGBA(image.Rect(0, 0, 16, 16))); err != nil {
		t.Fatal(err)
	}
	body, err := json.Marshal(spriteToolRequest{Mode: "cutout", Image: imageData.Bytes()})
	if err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:4173/api/project/tools/sprite-gen", bytes.NewReader(body))
	output := httptest.NewRecorder()
	project.spriteTool(output, req)
	if output.Code != http.StatusOK || output.Header().Get("Content-Type") != "image/png" || !bytes.Equal(output.Body.Bytes(), imageData.Bytes()) {
		t.Fatalf("cutout response: %d %s", output.Code, output.Header().Get("Content-Type"))
	}
}
