package main

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"encoding/json"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

type unityPackageFixtureEntry struct {
	name string
	data []byte
	kind byte
}

func unityPackageFixture(t *testing.T, entries ...unityPackageFixtureEntry) []byte {
	t.Helper()
	var compressed bytes.Buffer
	zipped := gzip.NewWriter(&compressed)
	archive := tar.NewWriter(zipped)
	for _, entry := range entries {
		if err := archive.WriteHeader(&tar.Header{Name: entry.name, Typeflag: entry.kind, Mode: 0600, Size: int64(len(entry.data))}); err != nil {
			t.Fatal(err)
		}
		if _, err := archive.Write(entry.data); err != nil {
			t.Fatal(err)
		}
	}
	if err := archive.Close(); err != nil {
		t.Fatal(err)
	}
	if err := zipped.Close(); err != nil {
		t.Fatal(err)
	}
	return compressed.Bytes()
}

func TestUnityPackageInspectAndSelect(t *testing.T) {
	const spriteGUID = "11443322aabbccddeeff009944221133"
	const clipGUID = "5a4a3322affeccddeeff009944221133"
	const spriteName = "Assets/Animation/Hero.png"
	var imageBytes bytes.Buffer
	if err := png.Encode(&imageBytes, image.NewNRGBA(image.Rect(0, 0, 20, 16))); err != nil {
		t.Fatal(err)
	}
	meta := "guid: " + spriteGUID + "\nTextureImporter:\n  spriteSheet:\n    sprites:\n    - serializedVersion: 2\n      name: hero\n" +
		"      rect:\n        x: 0\n        y: 4\n        width: 10\n        height: 8\n      pivot: {x: 0.25, y: 0.2}\n      internalID: 42\n    outline: []\n"
	clip := "AnimationClip:\n  m_PPtrCurves:\n  - curve:\n    - time: 0.1\n      value: {fileID: 42, guid: " + spriteGUID + ", type: 3}\n" +
		"    attribute: m_Sprite\n  m_Events:\n  - time: 0.1\n    functionName: Footstep\n"
	data := unityPackageFixture(t,
		unityPackageFixtureEntry{"./", nil, tar.TypeDir},
		unityPackageFixtureEntry{spriteGUID + "/asset", imageBytes.Bytes(), tar.TypeReg},
		unityPackageFixtureEntry{spriteGUID + "/asset.meta", []byte(meta), tar.TypeReg},
		unityPackageFixtureEntry{spriteGUID + "/pathname", []byte(spriteName + "\n00"), tar.TypeReg},
		unityPackageFixtureEntry{clipGUID + "/asset", []byte(clip), tar.TypeReg},
		unityPackageFixtureEntry{clipGUID + "/asset.meta", []byte("guid: " + clipGUID), tar.TypeReg},
		unityPackageFixtureEntry{clipGUID + "/pathname", []byte("Assets/Animation/Hero.anim"), tar.TypeReg},
	)
	request := func(query string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:4173/api/unity-package"+query, bytes.NewReader(data))
		r.Header.Set("Content-Type", "application/octet-stream")
		r.Header.Set("Origin", "http://127.0.0.1:4173")
		w := httptest.NewRecorder()
		editorHandler().ServeHTTP(w, r)
		return w
	}
	w := request("")
	if w.Code != http.StatusOK {
		t.Fatalf("archive inspection: %d %s", w.Code, w.Body.String())
	}
	var inventory unityInventory
	if err := json.Unmarshal(w.Body.Bytes(), &inventory); err != nil {
		t.Fatal(err)
	}
	if len(inventory.Assets) != 2 || inventory.MissingReferences != 0 {
		t.Fatalf("unexpected inventory: %+v", inventory)
	}
	animation, sprite := inventory.Assets[0], inventory.Assets[1]
	if len(animation.Animation) != 1 || animation.Animation[0].At != 100 || animation.Animation[0].ID != "42" ||
		len(animation.Events) != 1 || animation.Events[0].Name != "Footstep" || animation.ReferencePaths[spriteGUID] != spriteName {
		t.Fatalf("unexpected animation: %+v", animation)
	}
	if sprite.Width != 20 || sprite.Height != 16 || len(sprite.Sprites) != 1 || sprite.Sprites[0].Rect != [4]int{0, 4, 10, 8} ||
		sprite.Sprites[0].Pivot != [2]float64{.25, .8} {
		t.Fatalf("unexpected sprite: %+v", sprite)
	}
	w = request("?image=Assets%2FAnimation%2FHero.png")
	var images map[string][]byte
	if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &images) != nil || !bytes.Equal(images[spriteName], imageBytes.Bytes()) {
		t.Fatalf("selected image: %d %s", w.Code, w.Body.String())
	}
	w = request("?image=Assets%2FAnimation%2FMissing.png")
	if w.Code != http.StatusBadRequest || !strings.Contains(w.Body.String(), "Missing.png") {
		t.Fatalf("missing image: %d %s", w.Code, w.Body.String())
	}
}

func TestUnityPackageRejectsInvalidPathsDuplicateEntriesAndLinks(t *testing.T) {
	const guid = "11443322aabbccddeeff009944221133"
	for _, fixture := range []struct {
		name      string
		entries   []unityPackageFixtureEntry
		errorText string
	}{
		{"archive-traversal", []unityPackageFixtureEntry{{"../outside", nil, tar.TypeReg}}, "invalid archive path"},
		{"asset-traversal", []unityPackageFixtureEntry{{guid + "/pathname", []byte("Assets/../outside.png"), tar.TypeReg}}, "invalid Unity asset path"},
		{"duplicate-member", []unityPackageFixtureEntry{{guid + "/asset", nil, tar.TypeReg}, {guid + "/asset", nil, tar.TypeReg}}, "duplicate Unity package entry"},
		{"archive-link", []unityPackageFixtureEntry{{guid + "/asset", nil, tar.TypeSymlink}}, "unsupported archive entry type"},
	} {
		t.Run(fixture.name, func(t *testing.T) {
			_, err := indexUnityPackage(unityPackageFixture(t, fixture.entries...))
			if err == nil || !strings.Contains(err.Error(), fixture.errorText) {
				t.Fatalf("expected %q, got %v", fixture.errorText, err)
			}
		})
	}
	r := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:4173/api/unity-package", nil)
	r.Header.Set("Content-Type", "application/octet-stream")
	r.Header.Set("Origin", "https://foreign.invalid")
	w := httptest.NewRecorder()
	editorHandler().ServeHTTP(w, r)
	if w.Code != http.StatusForbidden {
		t.Fatalf("foreign origin status: %d", w.Code)
	}
}
