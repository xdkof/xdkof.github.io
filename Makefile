PY := python3

.PHONY: help sync new build check test deploy serve clean

help:
	@$(PY) tools/build.py --help

## Pull notes tagged 'publish' from the local Simplenote app into posts/
sync:
	@$(PY) tools/simplenote.py

## Write a new post: make new slug=my-post title="My title"
new:
	@$(PY) tools/build.py new $(slug) $(if $(title),"$(title)",)

## Regenerate the Writing list, post pages and feed.xml after editing posts
build:
	@$(PY) tools/build.py build

## Validate post frontmatter without changing any files
check:
	@$(PY) tools/build.py check

## Run the Worker's parser tests
test:
	@node --test tests/worker.test.mjs

## Deploy the Cloudflare Worker (needs wrangler logged in)
deploy:
	@cd worker && npx wrangler deploy

## Preview the site at http://localhost:8000
serve:
	@$(PY) -m http.server 8000

## Remove generated post pages and feed
clean:
	@$(PY) tools/build.py clean
