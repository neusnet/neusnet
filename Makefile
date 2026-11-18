.PHONY: all linux windows clean

all: linux windows

linux:
	bun run compile:linux

windows:
	bun run compile:windows

clean:
	rm -rf dist
