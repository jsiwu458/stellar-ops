# Security policy

## Supported versions

Only the latest release gets security fixes.

## Reporting a problem

Please report security problems privately, not in a public issue: on GitHub, open the
repository's **Security** tab and choose **Report a vulnerability**. Describe the problem, how to
reproduce it and what an attacker could do with it.

This is a hobby project: reports are handled on a best-effort basis, without a guaranteed response
time. Confirmed problems are fixed in a new release and credited in the changelog, unless you
prefer not to be named.

## Scope

- The display (`index.html`, `css/`, `js/`), for example script injection through feed data, URL
  parameters or saved settings.
- The local helper (`helper/stellar_helper.py`), which listens on `127.0.0.1:47827`: for example
  access from other websites, files served outside its allow-list, or crashing it remotely.
- The launchers (`run.sh`, `run.bat`).

The README's section on the helper describes the intended security model. Other programs and user
accounts on the same computer can query the helper directly; that is known and documented.
