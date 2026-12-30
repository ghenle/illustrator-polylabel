# illustrator-polylabel

## Overview

An Adobe Illustrator script that labels US Census congressional district maps. It starts each label midway between the middle of its district's *medial axis* (the line down its center) and its *pole of inaccessibility* (the point farthest from its edges), found with a port of Mapbox's [polylabel](https://github.com/mapbox/polylabel). Where the line between those two points runs too close to an edge, it starts the label at the middle of the medial axis. It then moves labels only where they would collide. Seven other methods are available, including the district's *geographic midpoint* (the center of its area).

The script also colors the map, highlights one selected district, and exports an SVG styled with CSS classes and a PNG. It can do this for every district in a state in one batch.

### How it works

The script works from two things at once: the map open in Illustrator, and the SVG file it came from. Illustrator discards the Census attributes when it opens an SVG, so the script reads names and shapes from the file, then matches them to the paths on screen.

Each run goes through these steps:

1. **Restore the original art.** The first run saves a hidden copy of the art. Every later run starts by restoring it, so results never build on an earlier run.
2. **Ask for the settings.** The setup screen reads the SVG and lists its districts. The first entry labels the whole state.
3. **Read the SVG.** Each path's name, GEOID and outline are read from the file. In a combined SVG, the visible map is separated from the hidden full set of districts.
4. **Line up the file and the document.** Comparing the bounds of the two gives the scale and position that turn SVG coordinates into Illustrator ones.
5. **Color the map.** Each path on screen is matched to its shape in the file by its bounds, then given the default or selected colors.
6. **Find the label points.** Each shape's label point is found with the [method](#starting-point) chosen in the setup screen. If the selected district lies inside a range, a dot is drawn at its point.
7. **Create and measure the labels.** Each label's text comes from the district's name. Illustrator lays out all the text in one go, and the script measures it to decide which labels need to wrap.
8. **Resolve overlaps.** The script tries several placement orders and keeps the best: no leader lines crossing a label if possible, then the most labels on their own district. The [labeling criteria](#labeling-criteria) give the full rules.
9. **Draw the result.** Labels move to their final positions, and any label moved off its district gets a leader line. With **MyCD**, labels that don't fit are made smaller or hidden instead.
10. **Save the files.** The SVG is built directly from the source shapes. The PNG is exported by Illustrator from the finished map. Both get a blank margin on every side.

With **Automate** on, steps other than the setup screen repeat for every entry in the list. The SVG is read once and each label point is found once, then reused for the rest of the batch. At the end, the document is put back as it was.

### How the code is organized

| Section of `polylabel-labels.jsx` | What it holds |
|---|---|
| **Settings** | Attribute names, label placement, ranges and export options |
| **Styling** | Colors, borders, fonts and sizes, and the exported SVG's `<style>` block |
| **Combined algorithms** | The list of label point methods, and the mixes: Selective, Hybrid and Weighted |
| **Geographic midpoint algorithm** | The center of a shape's area |
| **Pole of inaccessibility algorithm** | The port of polylabel |
| **Medial axis algorithm** | The middle of a shape's spine |
| **Straight skeleton algorithm** | The peak of a shape's straight skeleton |
| **Constrained Delaunay triangulation algorithm** | The largest triangle in a shape |
| **Common / Shared algorithm methods and functions** | Runs the chosen method, plus the geometry the methods share and the data types |
| **Reading the SVG** | Paths, attributes, groups and the district list |
| **Label text** | Turning attribute values and ranges into labels |
| **Label placement: overlaps and leader lines** | Moving labels that collide, and drawing leaders |
| **Building the exported SVG** | The SVG file's contents |
| **Running in Illustrator** | Everything that works with the document, the setup screen, and at the end the driver that starts a single run or an Automate batch |

The sections from Styling to Building the exported SVG don't use Illustrator, so they can be tested outside it.

Every function is documented above its code in [JSDoc](https://jsdoc.app/) format, and in the [function reference](FUNCTIONS.md), which also lists the Illustrator functions the script uses.

## Usage

1. Open the Census SVG in Illustrator.
2. Choose **File > Scripts > Other Script...** and pick `polylabel-labels.jsx`.
3. Pick a district from the list. The first entry, the state's FIPS code, labels the whole state with no district selected.
4. Click **Run**.

To list the script under **File > Scripts**, copy it to Illustrator's `Presets\en_US\Scripts` folder and restart Illustrator. Copy it there again after each update. To run it from the Actions panel or a function key, see [Adding a script as an action](ILLUSTRATOR.md).

Each run first restores the original art, so you can run the script repeatedly on the same document.

### The setup screen

The starting values work for Census SVGs, so for a first map you only need to choose a district and click **Run**. Rest the pointer on a field for more help.

| Section | Options |
|---|---|
| **Source SVG** | The file the map was opened from, and the names of the attributes that hold each district's name, ID and state |
| **Selected district** | The district to highlight, and whether to color the map |
| **Label 1** | The selected district's text: the pattern that picks it out of the name, whether to remove leading zeros, and whether it may use two lines |
| **Label 2** | The same for every other district, always on one line |
| **Label position and size** | Where labels start (see [Starting point](#starting-point)), the weight for the Weighted method, the font size, and optional dots for checking label points |
| **Files to save** | Whether to save an SVG and a PNG, the PNG's maximum width and height, **MyCD**, and the output folder |
| **Automate** | Makes a map image for every entry in the list |

A size set to `auto` fits the size of the map.

"Text to use" is a [regular expression](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Regular_expressions), a pattern that picks out part of the name. Label 1's needs two groups in parentheses: the word and the number.

### Automate

Tick **Automate** and choose an **Output folder** to process every entry in the list without prompts. The output folder receives:

| File | Contents |
|---|---|
| `06.svg`, `06.png` | The whole state (named by `STATEFP`) |
| `0611.svg`, `0611.png` | One district (named by `GEOID`) |
| `<source>_polylabel-log.txt` | Total runtime, the W3C contrast result, and a summary of every map. Personal and system details are left out: folder paths are cut to the file name, the names of your account and computer are removed, and the date has no time zone |

Existing files with the same names are replaced.

When the batch ends, even if it stopped early, the script puts the document back and fits everything in the window:

- **If the document had no unsaved changes when you started the script,** it is reverted: closed without saving and opened again from its file.
- **If it had unsaved changes,** including labels from an earlier run, reverting would lose your own edits. The script restores the original art instead and removes the layers it added.

The PNG is made as large as fits inside its maximum width and height, margin included, and keeps the map's proportions. At 2400 x 2400, California comes out 2091 pixels wide and 2400 high.

Tick **MyCD** for a small PNG with larger labels. It makes the PNG exactly 308 x 264 pixels and doubles the label font size, whether you typed a size or left it on auto. The map keeps its proportions, and the space it doesn't fill is empty canvas (transparent when `png_transparent` is on). Labels may use that space, but not the margin around it. The SVG gets the same canvas shape. The larger labels appear in the document and the SVG too. At this size leader lines are too thin to see, so none are drawn, and some labels are made smaller or hidden: see [why](#why-some-labels-are-hidden). Clearing the box brings back the width and height you had. MyCD files use the same names as normal ones, so save them to a different output folder.

Every SVG and PNG has a blank margin around the outermost edge of the map: 5% of its longer side, the same width on all four sides. Labels stay out of the margin. For the PNG, the script resizes the artboard while it exports, then puts it back. To change the margin, set `export_margin` at the top of the script; `0` turns it off.

## SVG input

Each `<path>` needs these attributes:

| Attribute | Used for |
|---|---|
| `fme:NAMELSAD` | Label text, e.g. `Congressional District 07` |
| `fme:GEOID` | Identifies the district, e.g. `0607` |
| `fme:STATEFP` | The whole-state entry and its file names, e.g. `06` |

If your SVG uses other names, enter them in the dialog's **Name Attribute**, **GEOID Attribute** and **State Attribute** fields. Their starting values are `label_attribute`, `geoid_attribute` and `statefp_attribute` at the top of the script. If no STATEFP is found, the first two digits of the GEOIDs are used.

Two layouts work:

- **One group of paths:** every path is a district.
- **Two groups:** the group whose id ends in `with_range` is the map. It may contain *range* paths: several districts merged into one shape, with no `GEOID` and a name such as `28-39, 41-47`. The other group holds every district, stays hidden, and supplies the shape of a selected district that lies inside a range.

## Labeling criteria

These are the criteria for normal maps. Maps made with **MyCD** ticked have [their own](#mycd-labeling-criteria).

### Label text

| Path | Label | Example |
|---|---|---|
| Selected district | Last two words of `NAMELSAD`, leading zeros trimmed, in bold italic capitals | `DISTRICT 7` |
| Any other district | Number only, leading zeros trimmed | `7` |
| Range | The whole value, without the selected district's number if it is in the range | `28-39, 41-45, 47` |

The styles below follow the Census Bureau's district maps. The font size scales with the width of the map.

| Label | Size |
|---|---|
| Ordinary district, or a range | The font size |
| Tight district | 82% of it (`label_tight_scale`) |
| Selected district | 120% of it (`selected_label_scale`) |

A district is tight if even its widest spot is closer to its edges than 0.63 times the font size (`label_tight_room`).

### Starting point

- Every label starts centered on its shape's label point. The setup screen's **Label point** list sets how that point is found. The first three are mixes of two methods: the list marks them *(mix)*, and their description below it is blue.

  | Method | Label point |
  |---|---|
  | Selective | The horizontal midpoint of the medial axis: the point on the shape's spine midway between the spine's left and right ends. Where that is too close to the shape's edge, the pole of inaccessibility. |
  | Hybrid | The geographic midpoint, or where that is outside the shape or too close to its edge, the nearest suitable point to it on a straight line to the pole of inaccessibility. |
  | Weighted (default, at 50%) | A point part of the way along a straight line from the medial axis point (see Medial axis below) to the pole of inaccessibility, set by **Weight (%)**: 0 is the medial axis point and 100 is the pole of inaccessibility. If any of the line is outside the shape or too close to its edge, the medial axis point is used instead. |
  | Geographic midpoint | **For testing only.** The midpoint, unaltered. In a curved shape it can be outside the shape. |
  | Pole of inaccessibility | The point inside the shape farthest from its edges, found by polylabel. A label there is as clear of the edges as it can be. |
  | Medial axis | Halfway along the shape's spine, the longest line down its center. If that is too close to the edge, the nearest point along the spine with enough room. |
  | Straight skeleton | The last place left when every side of the shape moves inward at the same speed. If that is too close to the edge, the pole of inaccessibility. |
  | Constrained Delaunay triangulation | The center of the largest triangle when the shape is divided into triangles between its corners. If that is too close to the edge, the next largest with enough room. |

- The geographic midpoint is the center of the shape's area on the map, its balance point. It is worked out from the map's own coordinates, because the SVG holds no latitude or longitude.
- In a curved district, the geographic midpoint can fall outside the shape. Hybrid then uses another point. The Geographic midpoint method leaves the label there: it has no leader line unless it is moved, so it may look as if it belongs to a neighbor. The run summary says how many shapes were affected.
- A point is too close when its distance to the nearest edge is less than half the pole of inaccessibility's (`selective_min_clearance`). Set that to `0` to use each method's first choice wherever it is inside its shape.
- For a shape made of several polygons, the point comes from the largest polygon by area, with its holes taken into account.

#### Choosing a method

Start with Weighted at 50%. It came closest to the labels on a Census Bureau map of California: 29 of 33 finished labels were within one label height, compared with 20 to 24 for Geographic midpoint, Hybrid, Pole of inaccessibility and Selective. That is one state, so another method may suit a different one better:

| If you want | Try |
|---|---|
| Labels on their district's center line, midway from left to right, but never close to an edge | Selective |
| Labels at the center of their district's area, or as near to it as they can be without crowding an edge | Hybrid |
| To choose how far each label sits from the middle of its district's spine (medial axis, 0%) toward the point farthest from the edges (pole of inaccessibility, 100%) | Weighted |
| To test where the unaltered midpoint falls (not for finished maps) | Geographic midpoint |
| Labels as far from their district's edges as possible | Pole of inaccessibility |
| Labels halfway along long or curved districts | Medial axis |
| Other ways of finding the widest part, to compare | Straight skeleton, Constrained Delaunay triangulation |

> **Don't use Geographic midpoint for a finished map.** It is included only for testing and comparing label points. It can put a label outside its district, with nothing to show which district it names. Hybrid uses the same midpoint, but only where it is safely inside.

Selective, Weighted and Medial axis (which all use the medial axis) and Straight skeleton take the longest to work out. In an Automate batch, each point is found only once.

#### How each method decides

A point is **suitable** if it is inside the shape and not too close to its edge.

**Selective** and **Hybrid** each have a first choice, and another point for where that isn't suitable:

| | Selective | Hybrid |
|---|---|---|
| First choice | Horizontal midpoint of the medial axis | Geographic midpoint |
| If that isn't suitable | Pole of inaccessibility | Nearest suitable point to the geographic midpoint, on a straight line to the pole of inaccessibility |

Selective finds the shape's spine (see Medial axis below) and takes the point on it midway between the spine's left and right ends. If a winding spine passes that position more than once, it takes the point with the most room. "Horizontal" refers to left and right on the map only, so in a tall, narrow district the point can be well above or below the middle.

**Weighted** starts with the medial axis point and the pole of inaccessibility, and draws a straight line between them:

| | Weighted |
|---|---|
| Whole line suitable | Slides along the line by the weight |
| Any of the line not suitable | Medial axis point, whatever the weight |

Each shape has its own line. The percentage is a share of that shape's line, so at the same weight a shape with a long line moves further than one with a short line. At 50%, a 40 pt line moves the label point 20 pt and a 600 pt line moves it 300 pt.

**Medial axis** doesn't use the geographic midpoint. The medial axis is the shape's skeleton: the centers of all the circles that fit inside the shape and touch its edge in at least two places. The script finds its longest path, the spine, and uses the point halfway along its length, where Selective uses the point halfway across from left to right. The spine bends with the shape, so this suits long or curved districts. Its widest point isn't used, because that is the pole of inaccessibility.

The medial axis is worked out from about 600 points spaced along the outline (`MEDIAL_SAMPLES`), so it is a close approximation. Where two spots on the spine are equally near the halfway point, a small change to the outline can switch between them.

**Straight skeleton** is like the highest point of a roof built over the shape. It is often close to the pole of inaccessibility, but differs where the outline has inward corners. The outline is first simplified to at most 80 corners (`SKELETON_CORNERS`) to keep it quick. The result depends on small details of the outline, so in some shapes a different level of simplification moves the point a long way.

**Constrained Delaunay triangulation** divides the shape into triangles that use only its own corners and never cross its outline. The largest triangle tends to be in the widest part of the shape, where the outline has few corners.

#### Comparing methods

Tick **Mark each label point with a dot**, then run the script once for each method or weight. Use a different output folder each time, because files with the same name are replaced. The dots show the label points themselves, before any label is moved to avoid an overlap. The "Label points" line of the run summary records the method and weight used.

If changing the weight seems to make no difference, check that:

- **Weighted is chosen.** The weight is ignored, and its field grayed out, for the other methods.
- **The shape's whole line is suitable.** If not, the weight has no effect on that shape. The run summary says how many shapes this applies to.
- **The line is long enough to notice.** In a compact shape the two points are almost in the same place.
- **The label wasn't moved.** A label shifted to avoid an overlap no longer shows its label point.

### Rules that always apply

With **MyCD** ticked, the margin and overlap rules below still hold, but [its own rules](#mycd-labeling-criteria) replace the rest.

- Labels stay out of the blank margin around the map. The only exception is a map where a label would otherwise have no clear spot.
- Labels do not overlap each other. A label with no clear spot anywhere stays on its starting point and is reported.
- Without MyCD, a label moved so that its center is off its own district gets a leader line. A label that starts outside, which only Geographic midpoint can cause, gets one only if it is moved. The selected label of a district inside a range gets one only if there is no room right beside its dot. A range's label placed outside the range always has an arrow to it.
- Labels do not cover the dot that marks a selected district inside a range, or any leader line, except in the last-resort case below (step 5).

### Overall goal

The script tries several placement orders and keeps the best result, judged in this order:

1. Fewest leader lines crossing a label
2. Most labels on their own district, so the fewest leader lines
3. Least total movement

The selected label is placed first, then labels from the smallest district to the largest. Range labels that go outside their range are placed last. Other labels that end up off their district are placed earlier in the next attempt. Afterward, the script tries to bring any label with a leader back onto its district by shifting neighbors within theirs.

### Where a label goes

Each label takes the first of these that is available:

1. Its starting point, if that is clear. It does not have to fit inside the district.
2. The nearest clear spot where the whole label fits inside its district.
3. The nearest clear spot where the label's center is inside its district.
4. The nearest clear spot outside, with a leader line that crosses no other label.
5. The nearest clear spot outside, with a leader line that does cross a label. The run summary reports these.

Sideways moves are preferred: vertical distance counts double.

### Size and wrapping

- A label may shrink by up to 7% from the size above to fit its district or keep clear of its neighbors.
- One line is preferred. The selected label may wrap onto two lines (`DISTRICT` / `7`) when that keeps it on its district or gives it a clean leader line. A range label goes on two lines, split at a comma.

### Selected district

- It is outlined in the color of its label, and drawn on top of the other districts so the outline is unbroken. The outline stays inside the district's edge. Neither Illustrator scripts nor SVG can align a border to the inside, so the script draws it twice as wide and clips it to the district's shape. In the SVG's `.district.selected` rule, `stroke-width` is therefore twice the width you see.
- Its label stays on the starting point if it fits inside the district there, or if it covers no other label's starting point. Otherwise it moves.
- Unless it fits wholly inside its district, it also keeps clear of the other labels' starting points, so it does not push them away.
- **If it needs a leader line,** the label slides to where the line runs best through the gaps between the other labels. The line may slant, and may start anywhere along the near edge of the text. The script weighs these together:
  - a short line
  - space between the line and the labels it passes (`leader_clearance`)
  - space between this label and its neighbors
  - a blank area rather than districts behind the text
  - staying on the side of the district where the nearest clear spot was, and leaning the same way as the line
- **Inside a range:** the district's path is not drawn. A dot marks its starting point, and the label goes right beside the dot with no leader line. It prefers a blank area, such as the ocean, and the left or right of the dot. If there is no room beside the dot without covering another label's starting point, the label goes farther away, with a leader line to the dot.

### Ranges

- A range's label goes outside the range, at the nearest clear spot that crosses no border: off the map, or within one other district. An arrow runs from the label to just inside the range.
- If moving one other label within its own district brings the range's label much closer (70% of the distance or less), that label moves.
- A spot that crosses a border is used only if there is no better one nearby. If there is no spot at all, the label goes on the range, like any other label.
- To put these labels on their ranges, set `range_labels_outside` to `false`.

### Contrast check

Every run checks the text of every label shown, in every mode, against the colors behind it. The check uses the [W3C contrast ratio](https://www.w3.org/TR/WCAG22/#contrast-minimum) (WCAG 2.2, success criterion 1.4.3).

- **When it runs:** after labels reach their final places. It uses the fill of every district the label touches, and white for any part off the map. If there is more than one color, the lowest ratio counts.
- **What passes:** 4.5:1 or more, which is level AA for normal text. WCAG allows 3:1 for large text, but the script doesn't use that rule, because a map may be shown smaller than it was saved.
- **Run summary:** says how many labels pass, gives the lowest ratio, and names any that fail. A failing label is still drawn.
- **Automate log:** gives the result for the whole batch at the top, then every label's ratio under each map. A map with failing labels is listed as having problems.

The check doesn't cover district borders, leader lines, or anything else in the document. A transparent PNG placed on a page that isn't white needs its own check for labels off the map. If **Color the districts** is off, the check assumes the fill colors in the settings.

### Leader lines

- A leader runs from the edge of the text, after a small gap, to the district's starting point. If another label covers that point, it runs to an uncovered part of the district.
- It matches the label's text color and the border thickness of the district.
- Spots that would make the leader too short to read as a line are skipped, unless no clean route exists.

### Known limitation

A label counts as on its district when its center is inside it. A selected label can therefore hang over neighboring districts without a leader line.

## MyCD labeling criteria

MyCD makes a small map (308 x 264 px), so its labels follow their own rules. The [label text](#label-text) and [starting point](#starting-point) are the same as above; the rest of this section replaces the rules for moving, resizing and wrapping labels.

### Summary

| | Selected district | Other districts | Ranges |
|---|---|---|---|
| **Shown** | Always | If there is a suitable spot | If there is a suitable spot |
| **Text style** | Bold, such as `District 7` | Regular | Regular |
| **Full size** | 4.25% of the map's width | 4.25% of the map's width | 4.25% of the map's width |
| **Smallest size** | Never smaller | Set by its W3C contrast ratio | Set by its W3C contrast ratio |
| **Share of the label on its own shape** | No minimum | At least 50% | At least 50%, or 30% if nothing better |
| **Wrapping** | One line, or two to fit inside its district | One line | One line, or wrapped at its commas |
| **Leader line** | None | None | None |

Every label shown must also:

- stay out of the 5% margin around the canvas; the empty canvas beside the map may be used
- keep clear of every other label
- keep clear of the dot that marks a selected district inside a range
- pass the [W3C contrast check](#contrast-check): a ratio of 4.5:1 or more against every color behind it. A label that fails is still drawn, and the run summary and log name it

### Why some labels are hidden

- **The selected district's outline is 1 pixel wide** (`mycd_outline_px`), so it shows at this scale. It stays inside the district, so a very small district is mostly outline color.
- **Leader lines are not visible at this scale.** They would be about 0.2 to 0.4 pixels wide. A line that thin blends into the fill behind it, which leaves a contrast ratio of about 1.5:1 for black lines and 2:1 for the selected label's. W3C asks for at least 3:1 for graphics that people need to see ([WCAG 2.2, 1.4.11](https://www.w3.org/TR/WCAG22/#non-text-contrast)).
- **Lines thick enough to see would obscure the districts.** W3C sets no line thickness, but a line needs to be about 1 pixel wide to meet 3:1 reliably. The smallest districts in California and Texas are only 3 to 8 pixels across, so lines that wide would cover much of them.
- **Text can only shrink so far.** Each label's W3C contrast level limits how small its text can be: see [Smallest text size](#smallest-text-size).

A label that doesn't fit on its district therefore can't be moved away and joined by a leader line, or shrunk until it fits. **Some labels must be hidden to prevent overlap.** The selected district's label is never hidden.

### Placement order

1. **The selected label goes first.** It takes the first of these that works:
   1. Wholly inside its district, as near its starting point as possible.
   2. On its starting point, if the district is at least twice the label's size.
   3. Right beside the district, or beside its dot if it is inside a range, in a blank area if one is near.
2. **The others follow, from the largest district to the smallest,** so the smallest districts are the first to lose their labels. Each stays on its starting point if it can, or else moves to the nearest suitable spot, preferring one where it fits wholly inside its district. It also keeps off the selected district.
3. **A label with no spot gets another try.** Up to three neighbors may shift within their own districts to make room.
4. **If that fails, text gets smaller.** The label and those neighbors may shrink halfway to their smallest size, then all the way to it.
5. **If there is still no spot, the label is hidden.** The run summary lists the hidden labels.

### Smallest text size

The smallest size depends on how well the text color stands out from the fill of the unselected districts, measured as a [W3C contrast ratio](https://www.w3.org/TR/WCAG22/#contrast-minimum) (WCAG 2):

| Contrast ratio | WCAG level | Smallest text in the PNG |
|---|---|---|
| 7:1 or more | AAA | 7 px (`mycd_min_font_px_aaa`) |
| 4.5:1 or more | AA | 8 px (`mycd_min_font_px_aa`) |
| Less than 4.5:1 | Below AA for normal text | Never made smaller |

WCAG sets contrast levels but no smallest font size, so the 7 px and 8 px limits are this script's own choice.

Full-size text follows the same limits. On a tall, narrow map such as Alabama's it would come out at 6.6 px, so the script raises it to 8 px, and the run summary says so. The limit used is the one for the lower of the two label colors' ratios against the unselected fill, so every map of a state gets the same size.

With the default colors:

| Text | Behind it | Ratio | Level |
|---|---|---|---|
| Other labels, `black` | Unselected district, `7ea9d6` | 8.5:1 | AAA, so they can go down to 7 px |
| Selected label, `77050b` | Unselected district, `7ea9d6` | 4.7:1 | AA |
| Selected label, `77050b` | Selected district, `fcfaf2` | 11.1:1 | AAA |

### Known limitation with MyCD

A selected label placed beside a small inland district covers part of its neighbors, because no blank area is close enough.

## Settings

You can use the script without changing any of these. They are in the **Settings** and **Styling** sections at the top of the script, where each one is explained. Those marked *(setup screen)* there are only that screen's starting values.

| Setting | Default | Meaning |
|---|---|---|
| `selected_geoid` | `'0646'` | Entry the district list starts on. `null`, or a GEOID that isn't in the SVG, starts it on the whole state |
| `default_label_fill`, `default_path_fill` | `black`, `7ea9d6` | Colors of unselected districts |
| `selected_label_fill`, `selected_path_fill` | `77050b`, `fcfaf2` | Colors of the selected district |
| `default_path_stroke_color` | `white` | Border color of the other districts |
| `selected_path_stroke_color` | `'auto'` | Outline color of the selected district; `'auto'` = the color of its label |
| `default_path_stroke_width`, `selected_path_stroke_width` | `'auto'` | Border widths in points, or scaled to the map |
| `selected_path_stroke_align` | `'inside'` | `'inside'` keeps the selected outline within the district. `'center'` = half of it lies outside |
| `label_font_size` | `'auto'` | Font size of an ordinary label in points; `'auto'` = 2.6% of the map's width (MyCD: 2.125%, before it is doubled) |
| `label_1_bold` | `true` | Set the selected label in bold |
| `label_1_italic` | `true` | Set the selected label in italics too; needs `label_1_bold` (not MyCD) |
| `label_1_caps` | `true` | Set the selected label in capitals (not MyCD) |
| `selected_label_scale` | `1.2` | The selected label's size, as a multiple of the font size (not MyCD) |
| `label_tight_scale` | `0.82` | Size of a label in a tight district, as a share of the font size; `1` = no smaller size (not MyCD) |
| `label_tight_room` | `0.63` | How little room makes a district tight, as a multiple of the font size (not MyCD) |
| `css_font_family` | `"Myriad Pro", Arial, sans-serif` | Fonts named in the saved SVG, first choice first |
| `shift_overlapping_labels` | `true` | Move labels that would overlap. `false` leaves them where they start, except with MyCD or a dot |
| `label_gap` | `0.15` | Space between labels, as a fraction of the font size |
| `label_shrink_max` | `0.07` | Most a label may shrink (0.07 = 7%) |
| `horizontal_preference` | `2` | How many times its length a vertical move counts |
| `label_point_method` | `'weighted'` | Starting choice for the label point: `'selective'`, `'hybrid'`, `'weighted'`, `'midpoint'`, `'pole'`, `'medial'`, `'skeleton'` or `'triangles'` |
| `weighted_position` | `50` | Weighted: starting value for how far the point is from the medial axis point to the pole of inaccessibility, in percent |
| `selective_min_clearance` | `0.5` | Every method except Geographic midpoint and Pole of inaccessibility: least distance to the edge a label point needs, as a share of the pole of inaccessibility's. Higher values replace a method's first choice more often |
| `prefer_largest_polygon` | `true` | Label a multi-part shape at its largest polygon |
| `range_group_suffix` | `'with_range'` | How the id of the map's group ends in an SVG with ranges |
| `wrap_range_labels` | `true` | Let long range labels wrap at their commas |
| `range_selected_as_dot` | `true` | Mark a selected district inside a range with a dot. `false` draws the district on top of the range |
| `callout_beside_dot` | `true` | Put that label right beside its dot, without a leader line, if there is room (not MyCD) |
| `range_labels_outside` | `true` | Put a range's label outside it, on two lines (not MyCD) |
| `range_label_arrow` | `true` | Draw an arrow from that label to the range; `false` = a plain line |
| `callout_prefer_blank` | `true` | Prefer blank areas for the label of a district inside a range |
| `middot_size` | `0.68` | Dot diameter, as a multiple of the font size |
| `leader_line_color`, `leader_line_width` | `'auto'` | Leader color and width; `'auto'` = the label's text color and the district's border width |
| `leader_text_gap` | `0.1` | Gap between text and leader, as a fraction of the font size |
| `leader_clearance` | `0.8` | Space the selected label's leader tries to keep from other labels, as a fraction of the font size. `0` = take the nearest spot |
| `leader_min_length` | `0.5` | Shortest visible leader, as a fraction of the font size |
| `export_classed_svg`, `export_png` | `true`, `true` | Whether the SVG and PNG boxes start ticked |
| `export_margin` | `0.05` | Blank margin on every side of the SVG and PNG, as a fraction of the map's longer side. `0` = none |
| `png_max_width`, `png_max_height` | `2400`, `2400` | Starting values for the PNG's maximum width and height in pixels, margin included |
| `mycd` | `false` | Whether MyCD starts ticked |
| `mycd_png_max_width`, `mycd_png_max_height` | `308`, `264` | The PNG's exact width and height in pixels with MyCD |
| `mycd_outline_px` | `1` | Width of the selected district's outline with MyCD, in pixels of the PNG. Used while `selected_path_stroke_width` is `'auto'` |
| `mycd_font_scale` | `2` | What MyCD multiplies the label font size by |
| `mycd_min_on_district` | `0.5` | Least share of a label that must be on its own district for MyCD to show it |
| `mycd_min_on_range` | `0.3` | The same for a range label that has no spot at that share |
| `mycd_min_font_px_aaa`, `mycd_min_font_px_aa` | `7`, `8` | Smallest MyCD text, in pixels of the PNG, for colors that meet WCAG level AAA and AA |
| `automate`, `output_folder` | `false`, `''` | Starting values for the Automate options |

## Tested maps

The placement rules were checked on every district and the whole state of three maps, outside Illustrator and with estimated text widths, using the Weighted method at 50%:

| State | Districts | Ranges | Leader lines per map | Labels hidden with MyCD |
|---|---|---|---|---|
| Alabama | 7 | No | 0 | 0 |
| California | 52 | Yes | 1 to 3, including the range's arrow | 6 to 8 |
| Texas | 38 | No | 1 to 2 | 7 to 10 |

No labels overlapped, no leader line crossed a label, and no label entered the margin. The smallest MyCD text was 7 px, and every label passed the contrast check.

Compared with a finished Census Bureau map of California's District 45, 28 of the 33 district numbers were within one label height of the Bureau's position, and 32 of 33 had the same text size, large or small.

## Credits

The Medial axis method was suggested by [FlorisSteenkamp/MAT](https://github.com/FlorisSteenkamp/MAT), a library that finds exact medial axes. It needs a modern JavaScript engine, which Illustrator's scripts don't have, so this script uses its own simpler version and none of the library's code. The straight skeleton and the triangulation are also the script's own.

The pole of inaccessibility algorithm is ported from [mapbox/polylabel](https://github.com/mapbox/polylabel), which is released under the ISC license; see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
