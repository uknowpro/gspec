package main

import (
	"archive/zip"
	"fmt"
	"image/png"
	"math"
	"path"
	"strings"
)

func verifySpriteAtlas(name string, entries map[string]*zip.File, readJSON func(string, any) error, report *archiveReport) error {
	type atlasFrame struct {
		Name, File, SharedWith    string
		X, Y, Width, Height       int
		OffsetX, OffsetY          int
		SourceWidth, SourceHeight int
	}
	var manifest struct {
		Kind             string
		Usage            string
		Version, Padding int
		Pages            []struct {
			File          string
			Width, Height int
		}
		Frames []atlasFrame
	}
	if err := readJSON(name, &manifest); err != nil {
		return err
	}
	frameLimit, sourceLimit := 64, 512
	switch manifest.Usage {
	case "outfits":
		frameLimit, sourceLimit = 2048, 2048
	case "":
	default:
		return fmt.Errorf("invalid sprite atlas usage in %q", name)
	}
	if manifest.Kind != "gspec-sprite-atlas" || manifest.Version != 1 || manifest.Padding < 0 || manifest.Padding > 16 ||
		len(manifest.Pages) == 0 || len(manifest.Pages) > 64 || len(manifest.Frames) == 0 || len(manifest.Frames) > frameLimit {
		return fmt.Errorf("invalid sprite atlas %q", name)
	}
	pages := make(map[string][2]int, len(manifest.Pages))
	for _, page := range manifest.Pages {
		entry := entries[path.Join(path.Dir(name), page.File)]
		if entry == nil || pages[page.File] != [2]int{} || path.Base(page.File) != page.File || !strings.HasSuffix(page.File, ".png") ||
			page.Width < 1 || page.Width > 4096 || page.Height < 1 || page.Height > 4096 {
			return fmt.Errorf("invalid sprite atlas page %q", page.File)
		}
		reader, err := entry.Open()
		if err != nil {
			return err
		}
		dimensions, err := png.DecodeConfig(reader)
		reader.Close()
		if err != nil || dimensions.Width != page.Width || dimensions.Height != page.Height {
			return fmt.Errorf("incorrect PNG size for sprite atlas page %q", page.File)
		}
		pages[page.File] = [2]int{page.Width, page.Height}
	}
	seen := make(map[string]atlasFrame, len(manifest.Frames))
	padding := manifest.Padding
	for _, frame := range manifest.Frames {
		size, found := pages[frame.File]
		if !found || frame.Name == "" || seen[frame.Name].Name != "" || frame.X < padding || frame.Y < padding || frame.Width < 1 || frame.Height < 1 ||
			frame.X > size[0]-padding-frame.Width || frame.Y > size[1]-padding-frame.Height || frame.SourceWidth > sourceLimit ||
			frame.SourceHeight > sourceLimit || frame.OffsetX < 0 || frame.OffsetY < 0 || frame.SourceWidth < frame.Width ||
			frame.SourceHeight < frame.Height || frame.OffsetX > frame.SourceWidth-frame.Width || frame.OffsetY > frame.SourceHeight-frame.Height {
			return fmt.Errorf("invalid sprite atlas cell %q", frame.Name)
		}
		if frame.SharedWith != "" {
			sibling := seen[frame.SharedWith]
			if sibling.Name == "" || sibling.SharedWith != "" || frame.File != sibling.File || frame.X != sibling.X || frame.Y != sibling.Y ||
				frame.Width != sibling.Width || frame.Height != sibling.Height {
				return fmt.Errorf("invalid shared sprite atlas cell %q", frame.Name)
			}
		} else {
			for _, sibling := range seen {
				if frame.File == sibling.File && frame.X < sibling.X+sibling.Width+2*padding && sibling.X < frame.X+frame.Width+2*padding &&
					frame.Y < sibling.Y+sibling.Height+2*padding && sibling.Y < frame.Y+frame.Height+2*padding {
					return fmt.Errorf("overlapping sprite atlas cells %q and %q", sibling.Name, frame.Name)
				}
			}
		}
		seen[frame.Name] = frame
	}
	if manifest.Usage == "outfits" {
		var looks struct {
			Kind, Atlas                 string
			Version, Width, Height, FPS int
			Outfits                     []struct {
				Name   string
				Frames []struct {
					Cell               string
					TimeMS, DurationMS float64
				}
				Markers []struct {
					Name   string
					TimeMS float64
				}
			}
		}
		if err := readJSON(strings.TrimSuffix(name, ".atlas.json")+".outfits.json", &looks); err != nil {
			return err
		}
		invalid := fmt.Errorf("invalid outfit timeline for %q", name)
		if looks.Kind != "gspec-outfits" || looks.Version != 1 || looks.Atlas != path.Base(name) ||
			looks.FPS < 1 || looks.FPS > 120 || len(looks.Outfits) < 1 || len(looks.Outfits) > 24 {
			return invalid
		}
		outfits := make(map[string]bool)
		for _, outfit := range looks.Outfits {
			if outfit.Name == "" || outfits[outfit.Name] || len(outfit.Frames) == 0 {
				return invalid
			}
			outfits[outfit.Name] = true
			end := 0.0
			for _, entry := range outfit.Frames {
				frame := seen[entry.Cell]
				if frame.Name == "" || !strings.HasPrefix(entry.Cell, outfit.Name+"-") ||
					frame.SourceWidth != looks.Width || frame.SourceHeight != looks.Height ||
					entry.DurationMS <= 0 || math.Abs(entry.TimeMS-end) > .002 {
					return invalid
				}
				delete(seen, entry.Cell)
				end = entry.TimeMS + entry.DurationMS
			}
			for _, marker := range outfit.Markers {
				if marker.Name == "" || marker.TimeMS < 0 || marker.TimeMS > end+.002 {
					return invalid
				}
			}
		}
		if len(seen) != 0 {
			return invalid
		}
		report.Frames += len(manifest.Frames)
	}
	return nil
}
