#!/bin/sh
# npm skips an optional dependency without failing when its download breaks
# (npm/cli#4828). Rolldown, the bundler inside Vite, ships its compiled core
# as such an optional package, so `npm ci` can "succeed" and `vite build`
# then dies with "Cannot find native binding". Check the binding here and
# install it explicitly if npm left it out, so the build fails early and
# clearly instead.
set -e
cd /app
if node -e "import('rolldown').then(()=>process.exit(0),()=>process.exit(1))"; then
  echo "rolldown native binding OK"
  exit 0
fi
version=$(node -p "require('./node_modules/rolldown/package.json').version")
libc=gnu
if [ -f /etc/alpine-release ]; then libc=musl; fi
arch=$(node -p "process.arch")
pkg="@rolldown/binding-linux-${arch}-${libc}@${version}"
echo "rolldown native binding missing; installing ${pkg}"
npm install --no-save --no-audit --no-fund "$pkg"
node -e "import('rolldown').then(()=>console.log('rolldown native binding OK'),e=>{console.error(e);process.exit(1)})"
