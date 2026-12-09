# Coven starter

The project [`coven new`](installer/README.md) makes new Coven applications from: a small, working API on [Coven](https://github.com/wabisque/coven-framework) — the server, health checks, sessions, a queue, mail, the config
for each, and tests — that runs and passes its tests as it stands.

```sh
npm install -g @coven-js/installer
coven new school-management          # asks for the options, makes the folder, its .env and (if you say) its tables
```

The **Auth kit** (registering, signing in, password reset, email confirmation — one `AuthenticationController`) and **options** (Realtime, Backups, Files, Deployment) are laid over this project by the installer: each is in [`kits/`](kits) as the files it adds and the lines it
adds to this project's at its markers (the comments `@coven:providers`, `@coven:routes` and the like). [`installer/`](installer/README.md) is the installer; `node installer/lib/matrix.mjs` makes every combination of the options and
runs each one's tests, which has to be green before a release.

## Working on the starter itself

```sh
npm install
mysql -uroot -e "create database coven_starter; create database coven_starter_testing"
npm test                                   # the bare project's own tests
node installer/lib/verify.mjs auth realtime --tarballs <folder of packed Coven packages>   # one combination, installed, typechecked, migrated, tested
```

What a project made from it says about itself is [`kits/base/files/README.md`](kits/base/files/README.md).
