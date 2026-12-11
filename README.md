<p align="center">
  <img src="https://raw.githubusercontent.com/hawkinslabdev/motomate/refs/heads/main/motomate/static/icon.svg" alt="MotoMate Logo" width="120" height="120">
</p>

<h1 align="center">MotoMate</h1>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL%203.0-blue" alt="License"></a>
  <a href="#"><img src="https://img.shields.io/github/actions/workflow/status/hawkinslabdev/motomate/.github%2Fworkflows%2Fbuild-container.yml" alt="GitHub Actions Workflow Status"></a>
  <a href="#"><img src="https://img.shields.io/github/v/tag/hawkinslabdev/motomate?label=version" alt="GitHub Tag"></a>
  <a href="https://coff.ee/hawkinslabdev"><img src="https://img.shields.io/badge/Support-Buy%20me%20a%20coffee-fdd734?logo=buy-me-a-coffee" alt="Support"></a>
</p>

Take control of your **vehicle maintenance** with MotoMate, a self-hosted (maintenance) tracking web application. Access your digital maintenance journal from any mobile device to log tasks right from the garage. Because it is self-hosted, your data and service history never leave your own hardware.

We want to make it incredibly simple for riders and vehicle enthusiasts to host their own maintenance journals. Unlike more complex systems such as [LubeLogger](https://lubelogger.com/?ref=github.com/hawkinslabdev/motomate), MotoMate is designed to strip your tracking down to the absolute essentials. 

> [!NOTE]
> **We need your help!** MotoMate is still *under development* and you may encounter bugs. Step in and help fix or build it by reporting issues, suggesting missing features, or, preferably, submitting a pull request.

View our [**demo-instance here**](https://motomate.mijnmotorparkeren.nl). Want to try it yourself? Then set-up your own instance using the instructions below.

<img width="100%" alt="MotoMate screenshot" src=".github/images/example.webp" />


## Getting Started

You can run MotoMate locally using Docker Compose:

```sh
# You need to generate a random AUTH_SECRET first:
echo "AUTH_SECRET=$(openssl rand -hex 32)" > .env
```

Then save the following contents into your `docker-compose.yml` file:

```yaml
services:
  motomate:
    image: ghcr.io/hawkinslabdev/motomate:latest
    ports:
      - "3000:3000"
    volumes:
      - ./data:/app/data
      - ./uploads:/app/uploads
    environment:
      - TZ=Europe/Amsterdam
      - PUBLIC_APP_URL=http://localhost:3000
      - PUBLIC_APP_ORIGINS=http://localhost
      - AUTH_SECRET=${AUTH_SECRET}
      - AUTH_ALLOW_REGISTRATION=false
      - AUTH_COOKIE_SECURE=false
    restart: unless-stopped
```

After downloading the image and starting the container, the application will be ready in a few seconds once database migrations complete. 

Looking for a complete list of environment variables? See the [docker-compose.yml](docker-compose.yml) and [.env.example](motomate/.env.example) example files.

## Account management

The `motomate` command manages accounts from the server shell. It works without SMTP or a signed-in user.

```bash
docker compose exec motomate motomate user list
docker compose exec motomate motomate user reset-password you@example.com
```

| Command | Effect |
|---|---|
| `user list` | Lists accounts with creation date, onboarding state and active sessions. |
| `user create <email>` | Creates an account and prints a generated password once. |
| `user reset-password <email>` | Sets a generated password, prints it once and signs out all sessions. |
| `user set-email <email> <new-email>` | Changes the sign-in email. |
| `user sessions <email>` | Lists active sessions. |
| `user revoke-sessions <email>` | Signs out all sessions. |

Changes ask for confirmation. Add `--yes` to skip the prompt, `--dry-run` to print the change without writing, and `--json` for machine-readable output. To set a password, pipe it in: `echo 'new-password' | docker compose exec -T motomate motomate user reset-password you@example.com --password-stdin --yes`. Run `motomate help` for all flags and exit codes. Outside Docker, run `npm run cli -- user list` in the `motomate` folder.

## Integrations

MotoMate exposes a complete OpenAPI interface for custom API integrations. It supports configurable notification handlers for alerts, OIDC authentication, and it connects directly with [S3-compatible](https://github.com/topics/s3) object storage and [Paperless-ngx](https://github.com/paperless-ngx/paperless-ngx) for automated document backups.

## Donate

[![Buy Me A Coffee](https://img.shields.io/badge/Buy_me_a_coffee-fdd734?\&logo=buy-me-a-coffee\&logoColor=black\&style=for-the-badge)](https://coff.ee/hawkinslabdev)
[![GitHub Sponsors](https://img.shields.io/badge/GitHub_Sponsors-30363d?style=for-the-badge\&logo=github\&logoColor=white)](https://github.com/sponsors/hawkinslabdev)

Want to support MotoMate? Drop a star on GitHub, or consider supporting development via GitHub Sponsors or Buy Me a Coffee.

## License

This project is licensed under the **AGPL 3.0** license. See [LICENSE](LICENSE) for details.

## Contributors

Made possible thanks to the following people:

<!-- ALL-CONTRIBUTORS-LIST:START - Do not remove or modify this section -->
<!-- prettier-ignore-start -->
<!-- markdownlint-disable -->
<table>
  <tbody>
    <tr>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/hawkinslabdev"><img src="https://avatars.githubusercontent.com/u/59891413?v=4&size=100" width="100px" height="100px" alt="Dan"/><br /><sub><b>Dan</b></sub></a><br /><a href="https://github.com/hawkinslabdev/motomate/commits?author=hawkinslabdev" title="Code">💻</a> <a href="#ideas-hawkinslabdev" title="Ideas, Planning, & Feedback">🤔</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://www.varrieur.dev/"><img src="https://avatars.githubusercontent.com/u/1863155?v=4&size=100" width="100px" height="100px" alt="Michael Varrieur"/><br /><sub><b>Michael Varrieur</b></sub></a><br /><a href="https://github.com/hawkinslabdev/motomate/commits?author=mvarrieur" title="Code">💻</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/gg64nou"><img src="https://avatars.githubusercontent.com/u/3111206?v=4&size=100" width="100px" height="100px" alt="Ovidiu"/><br /><sub><b>Ovidiu</b></sub></a><br /><a href="#translation-gg64nou" title="Translation">🌍</a></td>
      <td align="center" valign="top" width="14.28%"><a href="http://ovidiu.nl"><img src="https://avatars.githubusercontent.com/u/63847?v=4&size=100" width="100px" height="100px" alt="Ovidiu Curcan"/><br /><sub><b>Ovidiu Curcan</b></sub></a><br /><a href="https://github.com/hawkinslabdev/motomate/commits?author=Ovidiu" title="Code">💻</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/brdweb"><img src="https://avatars.githubusercontent.com/u/58915?v=4&size=100" width="100px" height="100px" alt="Jason Mitchell"/><br /><sub><b>Jason Mitchell</b></sub></a><br /><a href="https://github.com/hawkinslabdev/motomate/commits?author=brdweb" title="Code">💻</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/NJBodey"><img src="https://avatars.githubusercontent.com/u/135049486?v=4&size=100" width="100px" height="100px" alt="NJBodey"/><br /><sub><b>NJBodey</b></sub></a><br /><a href="https://github.com/hawkinslabdev/motomate/commits?author=NJBodey" title="Code">💻</a></td>
    </tr>
  </tbody>
</table>

<!-- markdownlint-restore -->
<!-- prettier-ignore-end -->

<!-- ALL-CONTRIBUTORS-LIST:END -->

Contributions including ideas, bug reports, and pull requests are welcome. Please open an issue to discuss any proposed changes or identified issues.
