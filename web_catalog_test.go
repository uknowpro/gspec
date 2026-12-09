package main

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func writeTestZip(t *testing.T, name string, files map[string]string) {
	t.Helper()
	var buffer bytes.Buffer
	writer := zip.NewWriter(&buffer)
	for file, content := range files {
		entry, err := writer.Create(file)
		if err != nil {
			t.Fatal(err)
		}
		entry.Write([]byte(content))
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Dir(name), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(name, buffer.Bytes(), 0o644); err != nil {
		t.Fatal(err)
	}
}

func TestWebCatalogSharesLevelSoundsAndStampsTheBuild(t *testing.T) {
	folder := t.TempDir()
	frames := func(page string) string {
		return `{"version":2,"atlas":"` + page + `","audio":"fx.wav","frames":[{"timeMs":0,"durationMs":50,"x":0,"y":0,"width":8,"height":8}]}`
	}
	for _, level := range []string{"1", "2"} {
		writeTestZip(t, filepath.Join(folder, "level-"+level, "fx.zip"), map[string]string{
			"fx.frames.json": frames("fx-" + level + ".png"), "fx-" + level + ".png": "png" + level, "fx.wav": "wav",
		})
	}
	writeTestZip(t, filepath.Join(folder, "spark--0123456789abcdef0123.zip"), map[string]string{
		"spark.frames.json": `{"version":2,"audio":"spark.wav","frames":[{"file":"page.png","timeMs":0,"durationMs":50,"x":0,"y":0,"width":8,"height":8}]}`,
		"page.png":          "png", "spark.wav": "s",
	})
	levels := filepath.Join(folder, "fx.levels.json")
	os.WriteFile(levels, []byte(`{"version":1,"kind":"gspec-levels","effect":"fx","levels":[{"level":1,"archive":"level-1/fx.zip"},{"level":2,"archive":"level-2/fx.zip"}]}`), 0o644)
	output := filepath.Join(folder, "public")
	// A file left from an earlier build of the effect is removed.
	os.MkdirAll(filepath.Join(output, "fx", "level-9"), 0o755)
	os.WriteFile(filepath.Join(output, "catalog.json"), []byte(`{"version":1,"kind":"gspec-web-catalog","effects":{"fx":{"priority":3,"frames":"old.json"}}}`), 0o644)
	var log bytes.Buffer
	if err := run([]string{"web", "--output", output, "--runtime", filepath.Join(folder, "spark--0123456789abcdef0123.zip"), levels}, &log, &log); err != nil {
		t.Fatal(err, log.String())
	}
	var catalog struct {
		Effects map[string]map[string]any `json:"effects"`
		GSpec   map[string]any            `json:"gspec"`
	}
	data, _ := os.ReadFile(filepath.Join(output, "catalog.json"))
	if err := json.Unmarshal(data, &catalog); err != nil {
		t.Fatal(err)
	}
	if catalog.Effects["spark"]["frames"] != "spark/spark.frames.json" || catalog.Effects["fx"]["frames"] != nil ||
		catalog.Effects["fx"]["priority"] != float64(3) {
		t.Fatalf("catalog effects = %v", catalog.Effects)
	}
	if levels := catalog.Effects["fx"]["levels"].(map[string]any); levels["2"] != "fx/level-2/fx.frames.json" {
		t.Fatalf("levels = %v", levels)
	}
	if catalog.GSpec["version"] != strings.TrimSpace(releaseVersion) {
		t.Fatalf("stamp = %v", catalog.GSpec)
	}
	shared := sharedAudioName("fx.wav", []byte("wav"))
	if content, err := os.ReadFile(filepath.Join(output, "fx", shared)); err != nil || string(content) != "wav" {
		t.Fatalf("shared sound: %q %v", content, err)
	}
	for _, level := range []string{"1", "2"} {
		var manifest map[string]any
		raw, _ := os.ReadFile(filepath.Join(output, "fx", "level-"+level, "fx.frames.json"))
		json.Unmarshal(raw, &manifest)
		if manifest["audio"] != "../"+shared {
			t.Fatalf("level %s audio = %v", level, manifest["audio"])
		}
		if _, err := os.Stat(filepath.Join(output, "fx", "level-"+level, "fx.wav")); !os.IsNotExist(err) {
			t.Fatalf("level %s kept its own sound", level)
		}
	}
	if _, err := os.Stat(filepath.Join(output, "fx", "level-9")); !os.IsNotExist(err) {
		t.Fatal("stale level folder was kept")
	}
	if content, _ := os.ReadFile(filepath.Join(output, "spark", "spark.wav")); string(content) != "s" {
		t.Fatal("a single archive keeps its sound beside its manifest")
	}
	runtimeFile, _ := os.ReadFile(filepath.Join(output, "web-pack-player.mjs"))
	if !strings.HasPrefix(string(runtimeFile), "// GSpec web runtime "+strings.TrimSpace(releaseVersion)) ||
		!strings.Contains(string(runtimeFile), "export async function loadGSpecAnimation") {
		t.Fatalf("runtime header: %.120s", runtimeFile)
	}
	writeTestZip(t, filepath.Join(folder, "bad.zip"), map[string]string{
		"bad.frames.json": `{"frames":[{"file":"../x.png"}]}`,
	})
	if err := buildWebCatalog(output, []string{filepath.Join(folder, "bad.zip")}, false, &log); err == nil || !strings.Contains(err.Error(), "unexpected file reference") {
		t.Fatalf("bad reference: %v", err)
	}
	if err := run([]string{"web", "--output", output}, &log, &log); err == nil {
		t.Fatal("expected a usage error without inputs")
	}
}

func TestBatchJobWebFolderIsTakenFromTheJob(t *testing.T) {
	folder := t.TempDir()
	plan := filepath.Join(folder, "jobs.json")
	os.WriteFile(plan, []byte(`{"project":".","jobs":[{"file":"a.gspec","levels":[1,2],"web":"../public/fx"},
		{"file":"b.gspec","web":"out","webRuntime":false},{"file":"c.gspec"}]}`), 0o644)
	_, jobs, err := readBatchPlan(plan)
	if err != nil {
		t.Fatal(err)
	}
	if jobs[0].web != filepath.Join(folder, "..", "public", "fx") || !jobs[0].webRuntime ||
		jobs[1].web != filepath.Join(folder, "out") || jobs[1].webRuntime || jobs[2].web != "" {
		t.Fatalf("web targets = %+v", jobs)
	}
	if strings.Contains(string(jobs[0].data), "web") || !strings.Contains(string(jobs[0].data), "levels") {
		t.Fatalf("job data = %s", jobs[0].data)
	}
	os.WriteFile(plan, []byte(`{"project":".","jobs":[{"file":"a.gspec","web":""}]}`), 0o644)
	if _, _, err := readBatchPlan(plan); err == nil || !strings.Contains(err.Error(), "web needs a folder") {
		t.Fatalf("empty web folder: %v", err)
	}
	result := batchResult{Path: filepath.Join(folder, "x.txt")}
	if err := buildJobWebCatalog(batchJob{web: filepath.Join(folder, "w")}, result, &bytes.Buffer{}); err == nil {
		t.Fatal("expected an error for a job without archives")
	}
}
