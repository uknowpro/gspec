package main

import (
	"bytes"
	"image"
	"image/png"
	"strings"
	"testing"
	"testing/fstest"
)

func TestUnitySourceInventory(t *testing.T) {
	const textureGUID = "11443322aabbccddeeff009944221133"
	const outsideGUID = "5a4a3322affeccddeeff009944221133"
	var pixels bytes.Buffer
	if err := png.Encode(&pixels, image.NewNRGBA(image.Rect(0, 0, 32, 24))); err != nil {
		t.Fatal(err)
	}
	meta := "fileFormatVersion: 2\nguid: " + textureGUID + "\n" +
		"TextureImporter:\n  spriteSheet:\n    sprites:\n    - serializedVersion: 2\n      name: shard\n" +
		"      rect:\n        x: 0\n        y: 4\n        width: 16\n        height: 15\n" +
		"      pivot: {x: 0.25, y: 0.2}\n      internalID: 42\n    outline: []\n"
	anim := "AnimationClip:\n  m_PPtrCurves:\n  - curve:\n    - time: 0\n" +
		"      value: {fileID: 42, guid: " + textureGUID + ", type: 3}\n" +
		"    - time: 2.2e-1\n      value: {fileID: 42, guid: " + textureGUID + ", type: 3}\n" +
		"    attribute: m_Sprite\n  m_SampleRate: 24\n  m_AnimationClipSettings:\n    m_StopTime: 0.65\n    m_LoopTime: 1\n" +
		"  m_Events:\n  - time: 0.22\n    functionName: Footstep\n    data: boot\n"
	prefab := "ParticleSystem:\n  InitialModule:\n" +
		"    startLifetime:\n      minMaxState: 0\n      scalar: 0.8\n" +
		"    startSpeed:\n      minMaxState: 1\n      scalar: 2\n" +
		"    startSize:\n      minMaxState: 0\n      scalar: 0.15\n" +
		"  m_Material: {fileID: 1, guid: " + outsideGUID + ", type: 2}\n"
	files := fstest.MapFS{
		"Assets/Sheet.png":      {Data: pixels.Bytes()},
		"Assets/Sheet.png.meta": {Data: []byte(meta)},
		"Assets/Step.anim":      {Data: []byte(anim)},
		"Assets/Glow.prefab":    {Data: []byte(prefab)},
	}
	result, err := inspectUnity(files, "")
	if err != nil || len(result.Assets) != 3 || result.MissingReferences != 1 {
		t.Fatalf("inventory = %+v, %v", result, err)
	}
	emitter, sheet, clip := result.Assets[0], result.Assets[1], result.Assets[2]
	if !strings.Contains(emitter.Draft, "timeline {\n    length = 800.0000ms") ||
		!strings.Contains(emitter.Draft, "visual \"particles\" {\n      size = 15.0000px") || strings.Contains(emitter.Draft, "speedMin") {
		t.Fatalf("unexpected constant draft: %s", emitter.Draft)
	}
	if sheet.GUID != textureGUID || len(sheet.Sprites) != 1 || sheet.Sprites[0].Rect != [4]int{0, 5, 16, 15} ||
		sheet.Sprites[0].Pivot != [2]float64{.25, .8} || sheet.Sprites[0].ID != "42" {
		t.Fatalf("unexpected sprite data: %+v", sheet)
	}
	if len(clip.Animation) != 2 || clip.Animation[1].At != 220 || clip.SampleRate != 24 || clip.LengthMS != 650 ||
		!clip.Loop || clip.ReferencePaths[textureGUID] != sheet.Path || len(clip.Events) != 1 || clip.Events[0] != (unityClipEvent{At: 220, Name: "Footstep"}) {
		t.Fatalf("unexpected clip data: %+v", clip)
	}
	if _, err := inspectUnity(files, "Assets/../Sheet.png"); err == nil {
		t.Fatal("accepted a path outside Assets")
	}
}
