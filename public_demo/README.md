# Histology-to-RNA search: interactive demo

A static web page that shows what CCMIL does with a whole-slide image of gastric cancer. It shows the class call
(inflamed or non-inflamed, from a 10-gene immune signature), a patch map of the model's inflamedness, and
search by case: the five TCGA patients whose RNA embeddings lie closest to the slide, each with its measured
10-gene profile.

Every result was computed in advance. The page has no server side, sends no requests to other sites and uploads
nothing.

## Viewing it

- **Locally:** open `index.html` in a browser. Everything is loaded with plain `<script>` and `<img>` tags, so
  it also works from `file://`.
- **Local web server (optional):** `python3 -m http.server 8000` in this folder, then open
  http://localhost:8000.

## Putting it on a website

Copy the whole folder to any static host (GitHub Pages, Netlify, Cloudflare Pages, a university web space, or a
subfolder of an existing site). No build step is needed. To show it inside another page:

```html
<iframe src="/histology-rna-demo/index.html" title="Histology-to-RNA search demo"
        style="width:100%;height:1400px;border:0" loading="lazy"></iframe>
```

A specific slide can be linked directly: `index.html#/tcga/TCGA-BR-4368-01A-01-BS1/1` or
`index.html#/visium/GC4/3` (the last number is the model, 1 to 5).

## What is inside

| Path | Content |
|---|---|
| `index.html`, `assets/` | page, styles and script (vanilla JavaScript, no libraries, system fonts) |
| `data/demo.js` | precomputed results: calls, positions, retrieved cases, gene profiles, colour scales |
| `data/visium/*.js` | per-spot values of each Visium section (loaded when the section is opened) |
| `img/slides/` | tissue crops of the held-out TCGA slides (1200 px) |
| `img/thumbs/` | thumbnails of query and retrieved slides |
| `img/maps/` | patch maps (inflamedness *t* and attention) for each slide and model, one pixel per patch |
| `img/visium/` | Visium section images (from the public low-resolution image) |

## Data and attribution

Only public data are used.

- **TCGA-STAD** (open access, NCI Genomic Data Commons): diagnostic and frozen slides with bulk RNA-seq. The
  Cancer Genome Atlas Research Network, *Nature* 513:202–209, 2014.
- **GEO GSE251950** (10x Visium, 10 sections from 9 patients): Lee SH et al., *Gut* 74(5):714–727, 2025,
  doi:10.1136/gutjnl-2024-332901.

Not included: hospital data of any kind, the Zenodo 15164980 Xenium section (controlled access since
December 2026, and its terms do not allow redistribution of derived data), model weights and CONCH patch
features.

## Method in one paragraph

The slide is tiled into patches and each patch is embedded with CONCH v1. CCMIL pools the patch embeddings with
attention conditioned on the histological subtype into one slide embedding. A second branch embeds the patient's
10-gene profile, and the two branches are trained together on 299 TCGA slides from 265 patients. The five models
come from five-fold cross-validation, and a TCGA slide is shown only with the models whose test split held it.
The Visium sections go through a label-free alignment to TCGA, fitted on the ten sections' own images. The
position *t* is the projection of an embedding onto the line from the non-inflamed to the inflamed RNA centroid
of the model's training patients (*t* = 0 and 1). The patch maps score every patch on its own, which probes the
model rather than giving a validated prediction for each patch.

CCMIL: Vila-Bagaria S, Teixidó M, Piñol M, Vilardell F, Montal R, Vilaplana V. Cross-modal contrastive learning
for the retrieval of immunotherapy-associated molecular signatures from histopathology. CaPTion, MICCAI 2026
Satellite Events, 2026.

Research use only. Not for diagnosis or treatment decisions.
