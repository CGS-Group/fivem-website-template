# Images de l'outil de build, épinglées par empreinte. Ce fichier ne construit
# rien : il est lu par .github/actions/setup-builder (CI et publication) et
# tenu à jour par Dependabot (écosystème docker, dossier /.github/buildkit),
# qui met à jour la version ET l'empreinte de chaque ligne.
#
#   buildkit       moteur de build lancé par docker/setup-buildx-action
#   frontend       interpréteur du Dockerfile (remplace « # syntax=docker/dockerfile:1 »
#                  du Dockerfile du projet, via l'argument BUILDKIT_SYNTAX)
#   sbom-scanner   générateur de la nomenclature logicielle (SBOM) jointe à l'image
#
# Mise à jour à la main : remplacer version et empreinte ensemble, l'empreinte
# étant celle de l'index multi-architecture lue sur le registre, par exemple
#   docker buildx imagetools inspect moby/buildkit:vX.Y.Z --format '{{json .Manifest}}' | jq -r .digest
# Une ligne sans empreinte sha256 fait échouer la CI et la publication.
FROM moby/buildkit:v0.35.2@sha256:806a47f64ca083ba5729962932a9a5221cce2caf09948e20e671161835091f0c AS buildkit
FROM docker/dockerfile:1.29.0@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183 AS frontend
FROM docker/buildkit-syft-scanner:1.13.0@sha256:a190379321cf51fba8c284a1834555b55e7bf58d577d574db23370461defc430 AS sbom-scanner
