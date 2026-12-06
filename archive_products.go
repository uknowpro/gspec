package main

import (
	"archive/zip"
	"fmt"
	"image/png"
	"io"
	"path"
	"strings"
)

func verifyProductReferences(entries map[string]*zip.File, readJSON func(string, any) error) error {
	linked := func(descriptor string, paths ...string) error {
		for _, name := range paths {
			if name != "" && entries[name] == nil {
				return fmt.Errorf("%s references a missing output: %q", descriptor, name)
			}
		}
		return nil
	}
	for name := range entries {
		switch {
		case strings.HasSuffix(name, ".image.json"):
			var descriptor struct {
				Alternatives map[string]string
			}
			if err := readJSON(name, &descriptor); err != nil {
				return err
			}
			for format, file := range descriptor.Alternatives {
				file = path.Join(path.Dir(name), file)
				if format != "webp" || entries[file] == nil {
					return fmt.Errorf("invalid texture alternative in %q", name)
				}
				reader, err := entries[file].Open()
				if err != nil {
					return err
				}
				var signature [12]byte
				_, err = io.ReadFull(reader, signature[:])
				_ = reader.Close()
				if err != nil || string(signature[:4]) != "RIFF" || string(signature[8:]) != "WEBP" {
					return fmt.Errorf("invalid WebP content in %q", file)
				}
			}
		case name == "gspec-provenance.json":
			var data struct {
				Version     int
				Source      string
				SourceFiles []string
			}
			if err := readJSON(name, &data); err != nil {
				return err
			}
			if data.Version != 1 || !strings.HasSuffix(data.Source, ".gspec") {
				return fmt.Errorf("invalid build provenance")
			}
			if len(data.SourceFiles) > 0 {
				if err := linked(name, "source/"+data.Source, "GSpec-Import.md"); err != nil {
					return err
				}
			}
			if err := linked(name, data.SourceFiles...); err != nil {
				return err
			}
		case strings.HasSuffix(name, ".tileset.json"):
			var data struct {
				Version               int
				Kind, Image           string
				Stride, Columns, Rows int
				Entries               []struct{ Column, Row, Frames int }
			}
			if err := readJSON(name, &data); err != nil {
				return err
			}
			if data.Version != 1 || data.Kind != "gspec-tileset" || data.Stride < 1 || data.Columns < 1 || data.Rows < 1 ||
				data.Stride > 4096/data.Columns || data.Stride > 4096/data.Rows || len(data.Entries) == 0 || entries[data.Image] == nil {
				return fmt.Errorf("invalid tile atlas descriptor %q", name)
			}
			cursor, err := entries[data.Image].Open()
			if err != nil {
				return err
			}
			metadata, err := png.DecodeConfig(cursor)
			_ = cursor.Close()
			if err != nil || metadata.Width != data.Columns*data.Stride || metadata.Height != data.Rows*data.Stride {
				return fmt.Errorf("tile atlas dimensions disagree with %q", name)
			}
			cells := make(map[[2]int]bool)
			for _, tile := range data.Entries {
				if tile.Column < 0 || tile.Row < 0 || tile.Row >= data.Rows || tile.Frames < 1 || tile.Frames > data.Columns-tile.Column {
					return fmt.Errorf("tile frames exceed atlas bounds in %q", name)
				}
				for i := 0; i < tile.Frames; i++ {
					cell := [2]int{tile.Column + i, tile.Row}
					if cells[cell] {
						return fmt.Errorf("overlapping tiles in %q", name)
					}
					cells[cell] = true
				}
			}
		case strings.HasSuffix(name, ".environment.json"):
			var data struct {
				Version int
				Kind    string
				Layers  []struct {
					Image       string
					Compression *struct{ Compact string }
				}
				Props []struct {
					Sheet                 struct{ Image string }
					VisualFile, SoundFile string
				}
				Lights []struct{ Cookie, Shadow, BlockerFile string }
				Bake   struct{ Image string }
			}
			if err := readJSON(name, &data); err != nil {
				return err
			}
			if data.Version != 1 || data.Kind != "gspec-environment" || data.Bake.Image == "" || len(data.Layers) == 0 {
				return fmt.Errorf("invalid environment descriptor %q", name)
			}
			if err := linked(name, data.Bake.Image); err != nil {
				return err
			}
			for _, layer := range data.Layers {
				if err := linked(name, layer.Image); err != nil {
					return err
				}
				if layer.Compression != nil {
					if err := linked(name, layer.Compression.Compact); err != nil {
						return err
					}
				}
			}
			for _, prop := range data.Props {
				if err := linked(name, prop.Sheet.Image, prop.VisualFile, prop.SoundFile); err != nil {
					return err
				}
			}
			for _, light := range data.Lights {
				if err := linked(name, light.Cookie, light.Shadow, light.BlockerFile); err != nil {
					return err
				}
			}
		case strings.HasSuffix(name, ".gamekit.json"):
			var data struct {
				Version   int
				Kind      string
				Colliders []struct{ Image string }
				Hitboxes  []struct{ Animation string }
				Prefabs   []struct{ Parts []struct{ File string } }
				Meshes    []struct{ Geometry, Material, Image string }
			}
			if err := readJSON(name, &data); err != nil {
				return err
			}
			if data.Version != 1 || data.Kind != "gspec-gamekit" {
				return fmt.Errorf("invalid game kit descriptor %q", name)
			}
			for _, collider := range data.Colliders {
				if err := linked(name, collider.Image); err != nil {
					return err
				}
			}
			for _, hitbox := range data.Hitboxes {
				if err := linked(name, hitbox.Animation); err != nil {
					return err
				}
			}
			for _, prefab := range data.Prefabs {
				for _, part := range prefab.Parts {
					if err := linked(name, part.File); err != nil {
						return err
					}
				}
			}
			for _, mesh := range data.Meshes {
				if err := linked(name, mesh.Geometry, mesh.Material, mesh.Image); err != nil {
					return err
				}
			}
		case strings.HasSuffix(name, ".material.json"):
			var data struct {
				Version  int
				Kind     string
				Textures []struct{ File, Descriptor string }
				Bake     struct{ File string }
			}
			if err := readJSON(name, &data); err != nil {
				return err
			}
			if data.Version != 1 || data.Kind != "gspec-sprite-material" || data.Bake.File == "" {
				return fmt.Errorf("invalid material descriptor %q", name)
			}
			if err := linked(name, data.Bake.File); err != nil {
				return err
			}
			for _, texture := range data.Textures {
				if err := linked(name, texture.File, texture.Descriptor); err != nil {
					return err
				}
			}
		case strings.HasSuffix(name, ".ui.json"):
			var data struct {
				Version int
				Kind    string
				Images  []struct{ File, Descriptor string }
				Widgets []struct {
					AnimationFile, AudioFile string
					Masks                    []struct{ File string }
				}
			}
			if err := readJSON(name, &data); err != nil {
				return err
			}
			if data.Version != 1 || data.Kind != "gspec-ui" {
				return fmt.Errorf("invalid UI descriptor %q", name)
			}
			for _, image := range data.Images {
				if err := linked(name, image.File, image.Descriptor); err != nil {
					return err
				}
			}
			for _, widget := range data.Widgets {
				if err := linked(name, widget.AnimationFile, widget.AudioFile); err != nil {
					return err
				}
				for _, mask := range widget.Masks {
					if err := linked(name, mask.File); err != nil {
						return err
					}
				}
			}
		}
	}
	return nil
}
