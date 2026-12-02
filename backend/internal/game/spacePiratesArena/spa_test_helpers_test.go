package spacePiratesArena

import flatbuffers "github.com/google/flatbuffers/go"

func flatbuffersBuilderForTest() *flatbuffers.Builder {
	return flatbuffers.NewBuilder(256)
}
