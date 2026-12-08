package main

import (
	"archive/zip"
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestLibraryKeepsPinnedRevisionsAndMentionsAffectedBuilds(t *testing.T) {
	dir := t.TempDir()
	if err := os.Mkdir(filepath.Join(dir, "components"), 0o755); err != nil {
		t.Fatal(err)
	}
	old := []byte("first revision")
	source := []byte(`import "components/spark.gspec"`)
	for name, body := range map[string][]byte{"opening.gspec": source, "components/spark.gspec": old, "duplicate.gspec": old} {
		if err := os.WriteFile(filepath.Join(dir, name), body, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	invoke := func(args ...string) (string, error) {
		t.Helper()
		var report bytes.Buffer
		err := runLibrary(append([]string{args[0], "--project", dir}, args[1:]...), &report, &report)
		return report.String(), err
	}
	pack := func(version string) string {
		t.Helper()
		name := filepath.Join(dir, version+".zip")
		if _, err := invoke("pack", "--output", name, "--id", "spells", "--version", version, "--origin", "Test project",
			"--license", "MIT", "--redistribution", "Keep notice", "--requires", "frames", "opening.gspec", "components/spark.gspec", "duplicate.gspec"); err != nil {
			t.Fatal(err)
		}
		return name
	}
	first := pack("1.0.0")
	z, err := zip.OpenReader(first)
	if err != nil {
		t.Fatal(err)
	}
	if len(z.File) != 3 {
		t.Fatalf("identical files were not deduplicated: %d", len(z.File))
	}
	z.Close()
	if report, err := invoke("preview", first); err != nil || !strings.Contains(report, `"requirements":["frames"]`) ||
		!strings.Contains(report, `"installed":false`) || !strings.Contains(report, `"opening.gspec":"add"`) {
		t.Fatalf("unexpected preview %s %v", report, err)
	}
	if _, err := invoke("install", first); err != nil {
		t.Fatal(err)
	}
	if _, err := invoke("install", first); err == nil {
		t.Fatal("expected duplicate install to fail")
	}
	if err := os.WriteFile(filepath.Join(dir, "components/spark.gspec"), []byte("second revision"), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := invoke("install", pack("1.0.1")); err != nil {
		t.Fatal(err)
	}
	if body, err := os.ReadFile(filepath.Join(dir, "gspec-library/spells/1.0.0/components/spark.gspec")); err != nil || !bytes.Equal(body, old) {
		t.Fatalf("old revision changed: %s %v", body, err)
	}
	if err := publishZip(filepath.Join(dir, "asset.zip"), func(writer *zip.Writer) error {
		file, err := writer.Create("gspec-provenance.json")
		if err != nil {
			return err
		}
		_, err = file.Write([]byte(`{"dependencies":["components/spark.gspec"]}`))
		return err
	}); err != nil {
		t.Fatal(err)
	}
	if report, err := invoke("affected", "components/spark.gspec"); err != nil ||
		!strings.Contains(report, `"opening.gspec"`) || !strings.Contains(report, `"asset.zip"`) {
		t.Fatalf("unexpected impact report: %s %v", report, err)
	}
	if _, err := invoke("relink", "--output", "linked.gspec", "opening.gspec", "components/spark.gspec",
		"gspec-library/spells/1.0.0/components/spark.gspec"); err != nil {
		t.Fatal(err)
	}
	if body, err := os.ReadFile(filepath.Join(dir, "linked.gspec")); err != nil || !strings.Contains(string(body), "spells/1.0.0/components/spark.gspec") {
		t.Fatalf("unexpected relinked data: %s %v", body, err)
	}
}
