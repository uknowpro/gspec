package main

import (
	"archive/zip"
	_ "embed"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"image"
	"image/draw"
	"image/png"
	"io"
	"path"
	"sort"
	"strings"
)

//go:embed integrations/gamemaker/gspec_import.gml
var gameMakerHelper string

type gameMakerFrame struct {
	File       string  `json:"file"`
	TimeMS     float64 `json:"timeMs"`
	DurationMS float64 `json:"durationMs"`
}
type gameMakerClip struct {
	Name    string           `json:"name"`
	Width   int              `json:"width"`
	Height  int              `json:"height"`
	Origin  [2]float64       `json:"origin"`
	Loop    bool             `json:"loop"`
	Frames  []gameMakerFrame `json:"frames"`
	Markers json.RawMessage  `json:"markers,omitempty"`
	Audio   string           `json:"audio,omitempty"`
}
type gameMakerIndex struct {
	Version   int             `json:"version"`
	Kind      string          `json:"kind"`
	Clips     []gameMakerClip `json:"clips"`
	Collision []string        `json:"collision,omitempty"`
}
type gameMakerSourceFrames struct {
	Version, Width, Height int
	Name, Playback, Audio  string
	Loop                   bool
	Pivot                  struct{ X, Y float64 }
	Frames                 []struct {
		X, Y, Width, Height, OffsetX, OffsetY int
		File                                  string
		TimeMS, DurationMS                    float64
	}
	Markers json.RawMessage
}

func runGameMakerExport(args []string, output, diagnostics io.Writer) error {
	flags := flag.NewFlagSet("gspec builds gamemaker", flag.ContinueOnError)
	flags.SetOutput(diagnostics)
	destination := flags.String("output", "", "GameMaker interchange archive")
	if err := flags.Parse(args); errors.Is(err, flag.ErrHelp) {
		return nil
	} else if err != nil {
		return err
	}
	if !strings.HasSuffix(*destination, ".zip") || flags.NArg() != 1 {
		return errors.New("usage: gspec builds gamemaker --output sprites.zip pack.zip")
	}
	archive, err := zip.OpenReader(flags.Arg(0))
	if err != nil {
		return err
	}
	defer archive.Close()
	if _, err := checkArchive(&archive.Reader, true); err != nil {
		return err
	}
	err = publishZip(*destination, func(writer *zip.Writer) error {
		return writeGameMakerExport(writer, &archive.Reader)
	})
	if err != nil {
		return err
	}
	fmt.Fprintln(output, *destination)
	return nil
}

func writeGameMakerExport(writer *zip.Writer, archive *zip.Reader) error {
	index := gameMakerIndex{Version: 1, Kind: "gspec-gamemaker", Clips: []gameMakerClip{}}
	files := make(map[string]*zip.File)
	var paths []string
	for _, file := range archive.File {
		files[file.Name] = file
		paths = append(paths, file.Name)
	}
	sort.Strings(paths)
	pixels := 0
	copied := make(map[string]bool)
	for _, name := range paths {
		switch {
		case strings.HasSuffix(name, ".gamekit.json"):
			key := "collision/" + strings.TrimSuffix(name, ".gamekit.json") + ".json"
			var shape struct {
				Colliders []struct {
					Name   string          `json:"name"`
					Image  string          `json:"image"`
					Points [][]float64     `json:"points"`
					Pivot  json.RawMessage `json:"pivot"`
				} `json:"colliders"`
				Hitboxes []map[string]any `json:"hitboxes"`
			}
			if err := decodeZipJSON(archive, name, &shape, 8<<20); err != nil {
				return err
			}
			for _, hitbox := range shape.Hitboxes {
				if animation, ok := hitbox["animation"].(string); ok {
					hitbox["clip"] = strings.TrimSuffix(animation, ".frames.json")
					delete(hitbox, "animation")
				}
			}
			target, err := writer.Create(key)
			if err != nil {
				return err
			}
			if err := json.NewEncoder(target).Encode(shape); err != nil {
				return err
			}
			index.Collision = append(index.Collision, key)
			for _, item := range shape.Colliders {
				if item.Image == "" || copied[item.Image] {
					continue
				}
				copied[item.Image] = true
				if err := transferZipEntry(writer, item.Image, zip.Store, files[item.Image]); err != nil {
					return err
				}
			}
		case strings.HasSuffix(name, ".image.json"):
			var descriptor struct {
				Kind, File    string
				Width, Height int
				Pivot         struct{ X, Y float64 }
			}
			if err := decodeZipJSON(archive, name, &descriptor, 8<<20); err != nil {
				return err
			}
			if descriptor.Kind != "sprite" {
				continue
			}
			key := strings.TrimSuffix(name, ".image.json")
			image := "sprites/" + key + "/0001.png"
			if err := transferZipEntry(writer, image, zip.Store, files[path.Join(path.Dir(name), descriptor.File)]); err != nil {
				return err
			}
			index.Clips = append(index.Clips, gameMakerClip{Name: key, Width: descriptor.Width, Height: descriptor.Height,
				Origin: [2]float64{descriptor.Pivot.X, descriptor.Pivot.Y}, Frames: []gameMakerFrame{{File: image, DurationMS: 1000}}})
		case strings.HasSuffix(name, ".frames.json"):
			var descriptor gameMakerSourceFrames
			if err := decodeZipJSON(archive, name, &descriptor, 8<<20); err != nil {
				return err
			}
			label := strings.TrimSuffix(name, ".frames.json")
			frameCount := len(descriptor.Frames)
			if descriptor.Width < 1 || descriptor.Height < 1 || descriptor.Width > 4096 || descriptor.Height > 4096 ||
				frameCount == 0 || frameCount > 3000 || descriptor.Width*descriptor.Height > (32_000_000-pixels)/frameCount {
				return fmt.Errorf("frame strip exceeds the GameMaker export pixel budget: %s", name)
			}
			pixels += descriptor.Width * descriptor.Height * frameCount
			clip := gameMakerClip{Name: label, Width: descriptor.Width, Height: descriptor.Height,
				Origin: [2]float64{descriptor.Pivot.X, descriptor.Pivot.Y}, Loop: descriptor.Loop || descriptor.Playback == "loop",
				Markers: descriptor.Markers}
			if err := writeGameMakerFrames(writer, name, descriptor, files, &clip); err != nil {
				return err
			}
			index.Clips = append(index.Clips, clip)
		}
	}
	if len(index.Clips) == 0 && len(index.Collision) == 0 {
		return errors.New("GameMaker export needs a frame manifest or game kit")
	}
	return writeGameMakerIndex(writer, index)
}

func writeGameMakerFrames(writer *zip.Writer, name string, descriptor gameMakerSourceFrames, files map[string]*zip.File, clip *gameMakerClip) error {
	var cachedPage string
	var atlas image.Image
	prefix := "sprites/" + clip.Name
	for i, frame := range descriptor.Frames {
		page := path.Join(path.Dir(name), frame.File)
		if cachedPage != page {
			file := files[page]
			if file == nil {
				return fmt.Errorf("missing frame page %s", page)
			}
			reader, err := file.Open()
			if err != nil {
				return err
			}
			atlas, err = png.Decode(reader)
			reader.Close()
			if err != nil {
				return err
			}
			cachedPage = page
		}
		cell := image.NewNRGBA(image.Rect(0, 0, descriptor.Width, descriptor.Height))
		draw.Draw(cell, image.Rect(frame.OffsetX, frame.OffsetY, frame.OffsetX+frame.Width, frame.OffsetY+frame.Height),
			atlas, image.Pt(frame.X, frame.Y), draw.Src)
		file := fmt.Sprintf("%s/%04d.png", prefix, i+1)
		target, err := writer.CreateHeader(&zip.FileHeader{Name: file, Method: zip.Store})
		if err != nil {
			return err
		}
		if err := png.Encode(target, cell); err != nil {
			return err
		}
		clip.Frames = append(clip.Frames, gameMakerFrame{File: file, TimeMS: frame.TimeMS, DurationMS: frame.DurationMS})
	}
	if descriptor.Audio != "" {
		source := files[path.Join(path.Dir(name), descriptor.Audio)]
		if source == nil {
			return fmt.Errorf("missing audio %s", descriptor.Audio)
		}
		clip.Audio = prefix + "/sound.wav"
		return transferZipEntry(writer, clip.Audio, zip.Store, source)
	}
	return nil
}

func writeGameMakerIndex(writer *zip.Writer, index gameMakerIndex) error {
	metadata, err := writer.Create("gspec.gamemaker.json")
	if err != nil {
		return err
	}
	if err := json.NewEncoder(metadata).Encode(index); err != nil {
		return err
	}
	script, err := writer.Create("gspec_import.gml")
	if err != nil {
		return err
	}
	if _, err := io.WriteString(script, gameMakerHelper); err != nil {
		return err
	}
	guide, err := writer.Create("GSpec-GameMaker.md")
	if err != nil {
		return err
	}
	_, err = io.WriteString(guide, "# GSpec in GameMaker\n\nCopy the extracted folder into your project's Included Files. "+
		"Use sprite_add with one PNG, one subimage, and the clip origin from gspec.gamemaker.json. "+
		"Choose the active frame by timeMs and durationMs. Clocks use milliseconds. "+
		"GameMaker stores sprite rotation in counterclockwise degrees, so invert a GSpec clockwise angle. "+
		"The collision folder contains the source game-kit polygons and frame hitboxes when exported.\n")
	return err
}

func validateGameMakerIndex(index gameMakerIndex, files map[string]*zip.File) (int, error) {
	if index.Version != 1 || index.Kind != "gspec-gamemaker" || len(index.Clips) == 0 && len(index.Collision) == 0 || files["gspec_import.gml"] == nil {
		return 0, errors.New("invalid GameMaker archive")
	}
	for _, file := range index.Collision {
		if files[file] == nil {
			return 0, fmt.Errorf("missing GameMaker collision file: %s", file)
		}
	}
	count := 0
	names := make(map[string]bool)
	for _, clip := range index.Clips {
		name := strings.ToLower(clip.Name)
		if names[name] || clip.Width < 1 || clip.Height < 1 || len(clip.Frames) == 0 || clip.Audio != "" && files[clip.Audio] == nil {
			return 0, fmt.Errorf("invalid GameMaker clip: %s", clip.Name)
		}
		names[name] = true
		var end float64
		for _, frame := range clip.Frames {
			file := files[frame.File]
			if file == nil || frame.DurationMS <= 0 || frame.TimeMS < end-.01 {
				return 0, fmt.Errorf("invalid GameMaker frame: %s", frame.File)
			}
			reader, err := file.Open()
			if err != nil {
				return 0, err
			}
			dimensions, err := png.DecodeConfig(reader)
			_ = reader.Close()
			if err != nil || dimensions.Width != clip.Width || dimensions.Height != clip.Height {
				return 0, fmt.Errorf("invalid GameMaker image size: %s", frame.File)
			}
			end = frame.TimeMS + frame.DurationMS
			count++
		}
	}
	return count, nil
}
