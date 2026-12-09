# Celerium

A Matrix client focusing primarily on simple, elegant and secure interface.
The main goal is to have an instant messaging application that is easy on
people and has a modern touch.

Celerium is a personal fork of [Cinny](https://github.com/cinnyapp/cinny)
by Ajay Bura.

## Getting started
```
npm ci
npm run build
```
Serve the files from `dist/` using your preferred webserver.

* The default homeservers and explore pages are defined in [`config.json`](config.json).

* You need to set up redirects to serve the assests. Example configurations;
[netlify](netlify.toml), [nginx](contrib/nginx/cinny.domain.tld.conf),
[caddy](contrib/caddy/caddyfile).
    * If you have trouble configuring redirects you can
    [enable hash routing](config.json#L35) — the url in the browser will have
    a `/#/` between the domain and open channel (ie. `example.com/#/home/`
    instead of `example.com/home/`) but you won't have to configure your webserver.

* To deploy on subdirectory, you need to rebuild the app youself after
updating the `base` path in [`build.config.ts`](build.config.ts).
    * For example, if you want to deploy on `https://example.com/app`, then
    set `base: '/app'`.

## Contributing and Developing

See [CONTRIBUTING.md](CONTRIBUTING.md) and [HACKING.md](HACKING.md).

## License
Cinny Project  
Copyright © 2024–present Ajay Bura  
https://cinny.in  

Celerium  
Modifications copyright © 2026–present Lightning11wins  
https://github.com/Lightning11wins/celerium  

Celerium is a modified version of Cinny and is licensed under the GNU Affero General Public License, 
Version 3 of the License (AGPL-3.0-only).
You may obtain a copy of the License at https://www.gnu.org/licenses/agpl-3.0.html
