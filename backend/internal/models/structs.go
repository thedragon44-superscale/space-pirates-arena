package models

type Vector2D struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

type QuadrantStats struct {
	Front     float64 `json:"front"`
	Rear      float64 `json:"rear"`
	Port      float64 `json:"port"`
	Starboard float64 `json:"starboard"`
}
