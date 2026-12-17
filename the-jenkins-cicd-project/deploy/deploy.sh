#!/usr/bin/env bash
set -euo pipefail
umask 077
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"

new_tag="${1:?usage: deploy.sh <12-char-commit>-<build-number>}"
if [[ ! "$new_tag" =~ ^[a-f0-9]{12}-[0-9]+$ ]]; then
    echo "Invalid image tag: $new_tag" >&2
    exit 2
fi

# Serialize deployments of this service (including manual invocations).
exec 9>.deploy.lock
flock -n 9 || { echo "Another deployment is running" >&2; exit 1; }

[[ -f .env ]] || { echo "Create .env from .env.example first" >&2; exit 1; }
old_tag=$(sed -n 's/^IMAGE_TAG=//p' .env)
[[ "$old_tag" == bootstrap || "$old_tag" =~ ^[a-f0-9]{12}-[0-9]+$ ]] || {
    echo "Invalid/missing old IMAGE_TAG in .env" >&2; exit 2;
}
# Use .env only for IMAGE_NAME / IMAGE_TAG; app.env holds runtime secrets.
unset IMAGE_NAME IMAGE_TAG
run_compose() {
    local tag="$1"; shift
    IMAGE_TAG="$tag" docker compose --env-file .env "$@"
}

echo "Deploying $new_tag (previous: $old_tag)"
# Only mutate the running container after the pull succeeds.
run_compose "$new_tag" pull app

if ! run_compose "$new_tag" up -d --no-deps --no-build --pull never --wait --wait-timeout 90 app; then
    echo "New release did not become healthy" >&2
    if [[ "$old_tag" != bootstrap ]]; then
        echo "Attempting rollback to $old_tag" >&2
        run_compose "$old_tag" up -d --no-deps --no-build --pull never --wait --wait-timeout 90 app \
            || echo "Rollback failed: inspect docker compose logs immediately" >&2
    else
        echo "First deployment: no previous release available" >&2
        # Stop the failed first-release container without deleting other services.
        run_compose "$new_tag" stop app || true
    fi
    exit 1
fi

# Commit the version only after the health check passes. Keep other lines.
tmp=$(mktemp .env.tmp.XXXXXX)
trap 'rm -f "$tmp"' EXIT
sed "s/^IMAGE_TAG=.*/IMAGE_TAG=$new_tag/" .env > "$tmp"
mv -- "$tmp" .env
run_compose "$new_tag" ps
echo "Deployment succeeded: $new_tag"
