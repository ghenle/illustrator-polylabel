# Function reference

Every named function in `polylabel-labels.jsx`, grouped by what it does. The same documentation sits above each function in the script, often in more detail. For how the parts work together, see the overview in the [README](README.md).

**Terms used below**

- **Ring:** one closed outline, as an array of `[x, y]` points. A shape is an array of rings; a ring inside another is a hole.
- **Label point (pole):** the point inside a shape farthest from its edges.
- **SVG units** are the coordinates in the source SVG, with y running down. **Points** are Illustrator's, with y running up.
- **Label 1** is the selected district's label. **Label 2** is every other label.
- **Leader:** a line joining a moved label to its district, stored as `[x1, y1, x2, y2]`.
- **Callout:** the label of a selected district that lies inside a range and is shown as a dot.

**Sections**

- [Running the script](#running-the-script)
- [Finding the label point (polylabel)](#finding-the-label-point-polylabel)
- [Reading the SVG](#reading-the-svg)
- [Label text and map layout](#label-text-and-map-layout)
- [Building the exported SVG](#building-the-exported-svg)
- [Geometry helpers](#geometry-helpers)
- [Placing the labels](#placing-the-labels)
- [Colours, sizes and matching](#colours-sizes-and-matching)
- [Inside a run](#inside-a-run)
- [PNG check, text and timing](#png-check-text-and-timing)
- [Working with the document's art](#working-with-the-documents-art)
- [Restoring the original art](#restoring-the-original-art)
- [The setup screen](#the-setup-screen)

## Running the script

### `polylabelRun(preset)`

Does one complete labelling run: restores the original art, shows the setup screen (unless given a preset), reads the SVG, colours the map, places the labels, saves the files and reports a summary. The settings and every function except the driver live inside it.

- `preset` (Object or null): null for an interactive run, or the options of an automated run (see showDialog, plus automated and cache)
- **Returns** (Object or undefined): { automate: options } when Automate was ticked; { problems, summary, line } from an automated run; otherwise nothing

### `driver`

An unnamed function that runs as soon as the script loads. Does one interactive run and, if Automate was ticked, one automated run per entry in the list, with a progress window, a log file and a final message.

## Finding the label point (polylabel)

### `polylabel(rings, precision)`

Finds the pole of inaccessibility: the point inside a shape that is farthest from its edges. It covers the shape with square cells and keeps splitting the most promising one until no cell can beat the best point by more than the precision.

- `rings` (Array): the shape's outlines, each an array of [x, y] points
- `precision` (number): how close to the true optimum to get, in the rings' units (default 1)
- **Returns** (Object): { x, y, distance }

### `addCell(cx, cy, ch, near)`

*Helper inside `polylabel`.* Measures a cell and queues it, or drops it early when it cannot contain a better point.

- `cx` (number): cell centre x
- `cy` (number): cell centre y
- `ch` (number): half the cell's size
- `near` (number): index in segs of the parent cell's nearest edge

### `edgeDistSq(px, py, s)`

*Helper inside `polylabel`.* Squared distance from a point to one edge in the flat segs array.

- `px` (number): point x
- `py` (number): point y
- `s` (number): index in segs where the edge starts
- **Returns** (number): squared distance

### `makeCell(x, y, h, rings)`

Makes a search cell with its signed distance and the best distance any point in it could have.

- `x` (number): centre x
- `y` (number): centre y
- `h` (number): half the cell's size (0 for a single point)
- `rings` (Array): the shape's outlines
- **Returns** (Object): { x, y, h, d: distance, max: best possible distance }

### `pointToPolygonDist(x, y, rings)`

Signed distance from a point to a shape's nearest edge: positive inside, negative outside.

- `x` (number): point x
- `y` (number): point y
- `rings` (Array): the shape's outlines
- **Returns** (number): signed distance

### `segDistSq(px, py, a, b)`

Squared distance from a point to a line segment.

- `px` (number): point x
- `py` (number): point y
- `a` (Array): segment start [x, y]
- `b` (Array): segment end [x, y]
- **Returns** (number): squared distance

### `centroidCell(rings)`

Makes a cell at the centroid of the shape's largest ring, a good first guess for the search.

- `rings` (Array): the shape's outlines
- **Returns** (Object): a cell (see makeCell)

### `MaxHeap()`

A priority queue of cells. The cell with the highest max always comes out first.

### `MaxHeap.prototype.size()`

Number of cells in the queue.

- **Returns** (number): the count

### `MaxHeap.prototype.push(item)`

Adds a cell to the queue.

- `item` (Object): a cell with a max value

### `MaxHeap.prototype.pop()`

Removes the cell with the highest max.

- **Returns** (Object): that cell

## Reading the SVG

### `scanSvgTags(svgText, fn)`

Walks through the SVG text and calls a function for every &lt;g&gt; and &lt;path&gt; tag, in order.

- `svgText` (string): the SVG file's text
- `fn` (Function): called as fn(closing, tag, attrs, selfClose)

### `isNameChar(c)`

*Helper inside `scanSvgTags`.* Tests whether a character can be part of a tag name (letters, digits, - _ : .).

- `c` (number): character code
- **Returns** (boolean): true if it can

### `readSvgPaths(svgText, attrName, idAttrName)`

Reads every &lt;path&gt; in the SVG, with all group transforms applied, so coordinates are in the SVG's viewport space. It uses plain string scanning (indexOf, charCodeAt) instead of regular expressions, because Illustrator's script engine is very slow at running them over long strings such as a path's "d" data.

- `svgText` (string): the SVG file's text
- `attrName` (string): attribute holding the label text
- `idAttrName` (string): attribute holding the GEOID
- **Returns** (Array): [{ attr: label text or null, geoid: GEOID or null, group: id of the nearest enclosing group that has one, or '', rings }]

### `geoidChoices(svgText, attrName, idAttrName, stateAttrName)`

Builds the setup screen's district list: the state's entry first, then every distinct GEOID in numeric order.

- `svgText` (string): the SVG file's text
- `attrName` (string): attribute holding the label text
- `idAttrName` (string): attribute holding the GEOID
- `stateAttrName` (string): attribute holding the state's FIPS code
- **Returns** (Array): [{ value: GEOID or null, statefp (first entry only), text }]

### `getAttr(attrs, name)`

Reads one attribute from the text of a tag, decoding the basic XML entities.

- `attrs` (string): the tag's text after its name
- `name` (string): attribute name, with any prefix
- **Returns** (string or null): the value, or null if the tag doesn't have it

### `isSpace(c)`

*Helper inside `getAttr`.* Tests for a space, tab or line break.

- `c` (number): character code
- **Returns** (boolean): true if it is white space

### `matMul(m1, m2)`

Multiplies two SVG transform matrices; the result applies m2 first, then m1.

- `m1` (Array): outer matrix [a, b, c, d, e, f]
- `m2` (Array): inner matrix
- **Returns** (Array): the combined matrix

### `parseTransform(s)`

Converts an SVG transform attribute (matrix, translate, scale, rotate, skewX, skewY, in any combination) to one matrix.

- `s` (string or null): the attribute's value
- **Returns** (Array or null): [a, b, c, d, e, f], or null if there is no transform

### `parsePathD(d)`

Converts path data to rings of points. Curves are reduced to their end points.

- `d` (string): the path's "d" attribute
- **Returns** (Array): rings, each with at least three [x, y] points

### `isCmd(t)`

*Helper inside `parsePathD`.* Tests whether a token is a command letter rather than a number.

- `t` (string or number): a token
- **Returns** (boolean): true for a command letter

### `num()`

*Helper inside `parsePathD`.* Takes the next token, which should be a number.

- **Returns** (number): the token

### `lineTo(nx, ny)`

*Helper inside `parsePathD`.* Adds a point to the current ring, starting a new ring if none is open.

- `nx` (number): point x
- `ny` (number): point y

### `closeRing()`

*Helper inside `parsePathD`.* Finishes the current ring and keeps it if it has at least three points.

### `pathTokens(d)`

Splits path data into command letters and numbers.

- `d` (string): the path's "d" attribute
- **Returns** (Array): command letters as strings, numbers as numbers

## Label text and map layout

### `trimZeros(s)`

Removes leading zeros ("07" becomes "7"); a value of only zeros becomes "0".

- `s` (string): the digits
- **Returns** (string): the trimmed text

### `labelFrom(value, re, trim)`

Makes label 2, the text for an unselected district, from the part of the name its regex matches.

- `value` (string or null): the path's name attribute
- `re` (RegExp): the label 2 regex
- `trim` (boolean): remove leading zeros
- **Returns** (string or null): the label, or null if nothing matched

### `rangeLabel(value, exclude)`

Makes a range's label: its whole value, optionally with one district number taken out.

- `value` (string or null): the path's name attribute
- `exclude` (number or null): district number to leave out, or null
- **Returns** (string or null): the label, or null if nothing is left

### `parseRange(s)`

Expands range text such as "28-39, 41-47" to its district numbers, sorted and without duplicates.

- `s` (string): the range text
- **Returns** (Array or null): the numbers, or null if the text isn't a list of numbers and ranges

### `formatRange(nums)`

Turns sorted numbers back into range text such as "28-39, 41, 43-47".

- `nums` (Array): sorted district numbers
- **Returns** (string): the range text

### `rangeLines(text, k)`

Splits a range label at its commas into lines of balanced length.

- `text` (string): the range label
- `k` (number): how many lines to make
- **Returns** (Array or null): the lines, or null if the label has too few parts

### `len(a, b)`

*Helper inside `rangeLines`.* Length in characters of a line holding parts a to b - 1, with its separators.

- `a` (number): first part
- `b` (number): the part after the last
- **Returns** (number): the length

### `rangeContains(value, n)`

Tests whether range text includes a district number.

- `value` (string or null): the range text
- `n` (number): the district number
- **Returns** (boolean): true if it does

### `districtNumber(geoid)`

Gets the district number from a GEOID by skipping the two state digits ("0646" gives 46).

- `geoid` (string or null): the GEOID
- **Returns** (number or null): the number, or null if there is none

### `splitShapes(shapes, rangeSuffix)`

Separates the map's paths from the hidden full set of districts, using the group whose id ends with the range suffix. Without such a group, every path is the map.

- `shapes` (Array): from readSvgPaths
- `rangeSuffix` (string): ending of the map group's id
- **Returns** (Object): { map, hidden, rangeGroupId, hiddenGroupId }

## Building the exported SVG

### `escapeXml(s)`

Escapes the characters that have a meaning in XML.

- `s` (string): any text
- **Returns** (string): text that is safe in an element or attribute

### `hexColor(setting)`

Converts a colour setting to CSS form.

- `setting` (string): a colour (see parseColor)
- **Returns** (string): such as "#7ea9d6"

### `fmt(v)`

Formats a number for the SVG, with at most two decimals.

- `v` (number): the number
- **Returns** (string): the text

### `buildCss(css)`

Builds the exported SVG's style block from the colours, widths and font settings.

- `css` (Object): { defFill, defStroke, defWidth, selFill, selStroke, selWidth, defLabel, selLabel, fontSize, bold, fontFamily, shrink, leaderColor, leaderWidth }
- **Returns** (string): the CSS rules

### `buildClassedSvg(o)`

Builds the whole exported SVG: districts, leader lines, marker, labels and optional pole dots, styled only through classes. Its size is in points, the same as the map in Illustrator, with y running down.

- `o` (Object): { box: map bounds in SVG units, scale: points per SVG unit, title, css: see buildCss, paths: [{ classes, geoid, name, rings }], labels: [{ classes, geoid, name, x, y, lines }], leaders: [{ classes, x1, y1, x2, y2 }], markers: [{ classes, geoid, name, x, y, r }], dots: [{ x, y, r }] }; positions are in SVG units, radii in points
- **Returns** (string): the SVG file's text

### `X(x)`

*Helper inside `buildClassedSvg`.* Converts a source x coordinate to the exported SVG.

- `x` (number): x in SVG units
- **Returns** (string): x in points, formatted

### `Y(y)`

*Helper inside `buildClassedSvg`.* Converts a source y coordinate to the exported SVG.

- `y` (number): y in SVG units
- **Returns** (string): y in points, formatted

### `dataAttrs(it)`

*Helper inside `buildClassedSvg`.* Writes an element's data-geoid and data-name attributes, if it has those values.

- `it` (Object): an item with geoid and name
- **Returns** (string): the attributes, or ''

## Geometry helpers

### `placementRings(shape, copied, copiedPoint)`

Gives the outlines to place a shape's label in once a district has been copied on top of it. The copied district counts as a hole. Used only when range_selected_as_dot is false.

- `shape` (Object): the shape to label
- `copied` (Object or null): the copied district's shape
- `copiedPoint` (Object or null): a point inside the copied district
- **Returns** (Array): rings

### `findSelected(split, geoid)`

Finds the selected district on the map or, failing that, in the hidden group together with the range that contains it.

- `split` (Object): from splitShapes
- `geoid` (string): the selected GEOID
- **Returns** (Object or null): { shape, fromHidden, range, number } (range and number only for a hidden district), or null if it isn't in the file

### `label1From(value, re, trim)`

Makes label 1, the selected district's text, in two parts so it can wrap.

- `value` (string or null): the path's name attribute
- `re` (RegExp): the label 1 regex
- `trim` (boolean): remove leading zeros from the second part
- **Returns** (Object or null): { first, second }, or null if nothing matched

### `rectFits(cx, cy, halfW, halfH, rings)`

Tests whether a box lies wholly inside a shape.

- `cx` (number): box centre x
- `cy` (number): box centre y
- `halfW` (number): half the box's width
- `halfH` (number): half its height
- `rings` (Array): the shape's outlines
- **Returns** (boolean): true if it fits

### `nearestOnRects(px, py, rects)`

Finds the point on any of the text's line boxes that is nearest to a point.

- `px` (number): point x
- `py` (number): point y
- `rects` (Array): one { x0, y0, x1, y1 } per line of text
- **Returns** (Array or null): [x, y], or null without boxes

### `gapLeader(seg, g)`

Shortens a leader at its text end to leave a small gap.

- `seg` (Array): [x1, y1, x2, y2], text end first
- `g` (number): the gap's length
- **Returns** (Array): the shortened leader

### `labelBoxes(items, spots)`

Lists the final box of each placed label, at its chosen wrapping and size.

- `items` (Array): the labels (see resolveLabels)
- `spots` (Array): their positions, from resolveLabels
- **Returns** (Array): [{ x, y, hw, hh }] in the same order

### `segHitsLabels(seg, boxes, self)`

Tests whether a line crosses any label box except one.

- `seg` (Array): [x1, y1, x2, y2]
- `boxes` (Array): from labelBoxes
- `self` (number): index of the box to ignore
- **Returns** (boolean): true if it crosses one

### `textLeaderStart(px, py, rects, boxes, self)`

Chooses where on the text a leader starts: as near as possible to its end point, without crossing another label or the label's own other lines.

- `px` (number): the leader's end x
- `py` (number): the leader's end y
- `rects` (Array): one box per line of text
- `boxes` (Array): every label's box
- `self` (number): index of this label's box
- **Returns** (Array or null): [x, y], or null if every start crosses a label

### `segEnterT(x1, y1, dx, dy, minX, minY, maxX, maxY)`

Finds how far along a segment it first enters a rectangle.

- `x1` (number): segment start x
- `y1` (number): segment start y
- `dx` (number): segment length in x
- `dy` (number): segment length in y
- `minX` (number): left
- `minY` (number): lower y
- `maxX` (number): right
- `maxY` (number): upper y
- **Returns** (number or null): 0 to 1, or null if it misses

### `segHitsRect(x1, y1, x2, y2, minX, minY, maxX, maxY)`

Tests whether a segment touches a rectangle (Liang-Barsky clipping).

- `x1` (number): start x
- `y1` (number): start y
- `x2` (number): end x
- `y2` (number): end y
- `minX` (number): left
- `minY` (number): lower y
- `maxX` (number): right
- `maxY` (number): upper y
- **Returns** (boolean): true if it does

### `parentKey(shape)`

Makes the name that ties a path to its label and leader, such as "geoid-0646" or "range-28-39-41-47".

- `shape` (Object): an SVG shape
- **Returns** (string): the key

### `ringsArea(rings)`

Adds up a shape's area, with holes subtracted.

- `rings` (Array): the shape's outlines
- **Returns** (number): the area

### `splitPolygons(rings)`

Splits a shape into separate polygons, each with its own holes.

- `rings` (Array): the shape's outlines
- **Returns** (Array): [{ rings, area }], largest first

### `labelPole(rings, precision)`

Finds a shape's label point, using only its largest polygon when prefer_largest_polygon is on.

- `rings` (Array): the shape's outlines
- `precision` (number): see polylabel
- **Returns** (Object): { x, y, distance }

### `shapePole(shape, rings, precision)`

Finds a shape's label point once and remembers it, so an automated batch doesn't search again.

- `shape` (Object): the shape that keeps the result
- `rings` (Array): the outlines to use
- `precision` (number): see polylabel
- **Returns** (Object): { x, y, distance }

### `insideRings(x, y, rings)`

Tests whether a point is inside a shape, allowing for holes.

- `x` (number): point x
- `y` (number): point y
- `rings` (Array): the shape's outlines
- **Returns** (boolean): true if inside

### `ringContains(ring, x, y)`

Tests whether a point is inside a single ring.

- `ring` (Array): an array of [x, y] points
- `x` (number): point x
- `y` (number): point y
- **Returns** (boolean): true if inside

### `rectTouchesRings(cx, cy, hw, hh, rings)`

Tests whether a box crosses any edge of a shape. No code calls it at present.

- `cx` (number): box centre x
- `cy` (number): box centre y
- `hw` (number): half the box's width
- `hh` (number): half its height
- `rings` (Array): the shape's outlines
- **Returns** (boolean): true if it does

## Placing the labels

### `resolveLabels(items, o)`

Places every label so that none overlap. It runs several passes in different orders and keeps the one with the fewest labels off their district, then the fewest crossing leaders, then the least movement.

- `items` (Array): [{ x, y: label point, w, h: label size, rings, area, fixed: selected label, callout: district shown as a dot, alts: other wrappings, alt: wrapping in use }]
- `o` (Object): { gap, maxR, vertical, obstacles, shrink, minLeader, preferBlank, blankReach, passes }
- **Returns** (Array): per label, { x, y, where, leader, scale, alt, crossing }

### `shrinkSteps(max)`

Lists the sizes a label may take, from full size down to the smallest allowed.

- `max` (number): most a label may shrink (0.07 = 7%)
- **Returns** (Array): scale factors, largest first

### `resolveLabelsOnce(items, o, order)`

Does one placement pass: places each label in the given order, then tries to remove leaders and unwrap labels.

- `items` (Array): the labels (see resolveLabels)
- `o` (Object): the options (see resolveLabels)
- `order` (Array): label indexes in the order to place them
- **Returns** (Array): one position per label (see resolveLabels)

### `clear(cx, cy, hw, hh)`

*Helper inside `resolveLabelsOnce`.* Tests whether a box is clear of every placed label, obstacle and leader.

- `cx` (number): box centre x
- `cy` (number): box centre y
- `hw` (number): half its width
- `hh` (number): half its height
- **Returns** (boolean): true if clear

### `leaderCrossesLabels(seg)`

*Helper inside `resolveLabelsOnce`.* Tests whether a leader crosses any label placed so far.

- `seg` (Array): [x1, y1, x2, y2]
- **Returns** (boolean): true if it does

### `leaderFor(cx, cy, hw, hh, px, py)`

*Helper inside `resolveLabelsOnce`.* Draws a straight leader from the edge of a label's box to a point.

- `cx` (number): box centre x
- `cy` (number): box centre y
- `hw` (number): half its width
- `hh` (number): half its height
- `px` (number): end x
- `py` (number): end y
- **Returns** (Array or null): [x1, y1, x2, y2], or null if the box covers the point

### `freePoints(it, bx0, by0, bx1, by1)`

*Helper inside `resolveLabelsOnce`.* Lists points of a district where a leader may end, nearest its label point first.

- `it` (Object): the label
- `bx0` (number): left of the district's bounds
- `by0` (number): lower y of the bounds
- `bx1` (number): right of the bounds
- `by1` (number): upper y of the bounds
- **Returns** (Array): up to 60 [x, y, squared distance]

### `covered(px, py)`

*Helper inside `freePoints`.* Tests whether a placed label covers a point.

- `px` (number): point x
- `py` (number): point y
- **Returns** (boolean): true if covered

### `cleanLeader(cx, cy, hw, hh, free)`

*Helper inside `resolveLabelsOnce`.* Finds the shortest leader to a district that crosses no label.

- `cx` (number): box centre x
- `cy` (number): box centre y
- `hw` (number): half its width
- `hh` (number): half its height
- `free` (Array): possible end points, from freePoints
- **Returns** (Array or null): the leader, or null if there is none

### `fallbackOutside(c, it, hw, hh, free)`

*Helper inside `resolveLabelsOnce`.* Makes the last-resort position: a clear spot whose leader crosses another label.

- `c` (Array): the spot [x, y]
- `it` (Object): the label
- `hw` (number): half its width
- `hh` (number): half its height
- `free` (Array): possible end points
- **Returns** (Object): a position marked crossing

### `longEnough(sg, cx, cy, hw, hh)`

*Helper inside `resolveLabelsOnce`.* Tests whether a leader would be long enough to read as a line.

- `sg` (Array): the leader
- `cx` (number): box centre x
- `cy` (number): box centre y
- `hw` (number): half its width
- `hh` (number): half its height
- **Returns** (boolean): true if it is

### `segHitsBoxes(sg, boxes)`

*Helper inside `resolveLabelsOnce`.* Tests whether a leader crosses any reserved spot. A spot that contains the leader's own end is ignored, because it can't be avoided.

- `sg` (Array): the leader
- `boxes` (Array): reserved spots { x, y, hw, hh }
- **Returns** (boolean): true if it does

### `clearOf(cx, cy, hw, hh, boxes)`

*Helper inside `resolveLabelsOnce`.* Tests whether a box keeps the required gap from a list of boxes.

- `cx` (number): box centre x
- `cy` (number): box centre y
- `hw` (number): half its width
- `hh` (number): half its height
- `boxes` (Array): boxes { x, y, hw, hh }
- **Returns** (boolean): true if clear

### `overMap(cx, cy, hw, hh)`

*Helper inside `resolveLabelsOnce`.* Tests whether a box covers any drawn district, to find blank areas for a callout label.

- `cx` (number): box centre x
- `cy` (number): box centre y
- `hw` (number): half its width
- `hh` (number): half its height
- **Returns** (boolean): true if it does

### `placeOne(it, hw0, hh0)`

*Helper inside `resolveLabelsOnce`.* Finds the best spot for one label: its own point, then inside its district, then partly inside, then outside with a leader. It also picks the largest size that works there.

- `it` (Object): the label
- `hw0` (number): half its full width
- `hh0` (number): half its full height
- **Returns** (Object): { res: the position, hw, hh: half sizes used }

### `chooseWraps()`

*Helper inside `resolveLabelsOnce`.* Unwraps labels after placement. A label on several lines goes back to the version with the fewest lines that stays clear of every label and leader at its spot and is placed at least as well: a label that fitted its district still fits, the selected label still avoids the others, and a leader stays clean.

### `clearExcept(x, cx, cy, hw, hh)`

*Helper inside `resolveLabelsOnce`.* Tests whether a box is clear of every label and leader except one label's own.

- `x` (number): index of the label to ignore
- `cx` (number): box centre x
- `cy` (number): box centre y
- `hw` (number): half its width
- `hh` (number): half its height
- **Returns** (boolean): true if clear

### `leaderCrossesOthers(seg, x)`

*Helper inside `resolveLabelsOnce`.* Tests whether a leader crosses any label except its own.

- `seg` (Array): the leader
- `x` (number): index of its label
- **Returns** (boolean): true if it does

### `repairLeaders()`

*Helper inside `resolveLabelsOnce`.* Tries to bring labels with leaders back onto their own district by moving neighbours within theirs.

### `lift(idxs)`

*Helper inside `resolveLabelsOnce`.* Takes labels and their leaders off the map while a repair is tried.

- `idxs` (Array): indexes of the labels

### `put(idx, res)`

*Helper inside `resolveLabelsOnce`.* Puts a label on the map at a position and records it.

- `idx` (number): the label's index
- `res` (Object): its position

### `bbox(it)`

*Helper inside `resolveLabelsOnce`.* Gets the bounds of a label's district, worked out once.

- `it` (Object): the label
- **Returns** (Array): [min x, min y, max x, max y]

### `pathSpots(it)`

*Helper inside `resolveLabelsOnce`.* Lists spots inside a label's district, nearest its point first, preferring sideways moves. Worked out once.

- `it` (Object): the label
- **Returns** (Array): up to 150 [x, y, weighted squared distance]

### `onPathRes(it, cx, cy)`

*Helper inside `resolveLabelsOnce`.* Describes a spot on a label's own district: on its point, wholly inside, or partly inside.

- `it` (Object): the label
- `cx` (number): spot x
- `cy` (number): spot y
- **Returns** (Object): a position without a leader

### `clearOfLeaders(cx, cy, hw, hh)`

*Helper inside `resolveLabelsOnce`.* Tests whether a box is clear of every leader.

- `cx` (number): box centre x
- `cy` (number): box centre y
- `hw` (number): half its width
- `hh` (number): half its height
- **Returns** (boolean): true if clear

### `clearPathSpot(idx)`

*Helper inside `resolveLabelsOnce`.* Finds the nearest clear spot on a label's own district.

- `idx` (number): the label's index
- **Returns** (Object or null): a position, or null if there is none

### `tryRepair(x)`

*Helper inside `resolveLabelsOnce`.* Tries to move one label back onto its district, shifting up to three neighbours. Everything is put back if any of them can't be placed.

- `x` (number): the label's index
- **Returns** (boolean): true if it worked

## Colours, sizes and matching

### `parseColor(s)`

Reads a colour setting: black, white, or a hex value with three or six digits. Throws an error for anything else.

- `s` (string): the setting
- **Returns** (Array): [red, green, blue], each 0 to 255

### `autoStrokeWidths(mapWidthPt)`

Works out border widths from the map's width: 1/1200 of it (0.5 pt on a 600 pt map, at least 0.45 pt), and twice that for the selected district so its outline stands out.

- `mapWidthPt` (number): the map's width in points
- **Returns** (Object): { def, sel } in points

### `clamp(v, lo, hi)`

*Helper inside `autoStrokeWidths`.* Limits a number to a range. No code calls it at present.

- `v` (number): the number
- `lo` (number): lowest allowed
- `hi` (number): highest allowed
- **Returns** (number): the limited number

### `round(v)`

*Helper inside `autoStrokeWidths`.* Rounds a width to the nearest 0.05 pt.

- `v` (number): the width
- **Returns** (number): the rounded width

### `autoLabelSizes(mapWidthPt, pngWidthPx)`

Works out the 'auto' sizes from the map's width, so labels look the same at any map size.

- `mapWidthPt` (number): the map's width in points
- `pngWidthPx` (number): wanted PNG width in pixels
- **Returns** (Object): { font, dot, precision } in points and pngScale in percent

### `r(v, step)`

*Helper inside `autoLabelSizes`.* Rounds a size to a multiple of a step, and to at least one step.

- `v` (number): the size
- `step` (number): the step
- **Returns** (number): the rounded size

### `sizeFrom(setting, auto)`

Resolves a size setting. Zero, negative and invalid values count as 'auto'.

- `setting` (string or number): 'auto' or a number
- `auto` (number): the value 'auto' stands for
- **Returns** (number): the size

### `strokeWidthFrom(setting, auto)`

Resolves a border width setting. Unlike sizeFrom, it accepts 0 (no border).

- `setting` (string or number): 'auto' or a number
- `auto` (number): the value 'auto' stands for
- **Returns** (number): the width in points

### `matchShape(gb, shapeBounds, tol)`

Finds the SVG shape that a document path came from, by comparing bounds.

- `gb` (Array): the path's bounds [left, top, right, bottom]
- `shapeBounds` (Array): every shape's bounds in document points
- `tol` (number): largest difference allowed on any side
- **Returns** (number): the shape's index, or -1

## Inside a run

### `say(msg)`

Reports a problem that ends the run.

- `msg` (string): the message

### `toAI(x, y)`

Converts an SVG point to a point in the document.

- `x` (number): x in SVG units
- `y` (number): y in SVG units
- **Returns** (Array): [x, y] in points

### `isSelected(shape)`

Tests whether a shape is the selected district.

- `shape` (Object): an SVG shape
- **Returns** (boolean): true if it is

### `ringsAfterCopy(shape)`

Gives a shape's outlines as they are on the finished map, with a copied district cut out.

- `shape` (Object): an SVG shape
- **Returns** (Array): rings

## PNG check, text and timing

### `pngInfo(f)`

Checks that a file is a complete PNG and reads its size.

- `f` (File): the file
- **Returns** (Object): { ok, width, height }, or { ok: false, problem }

### `u32(s, o)`

*Helper inside `pngInfo`.* Reads a four-byte whole number from binary text.

- `s` (string): the text
- `o` (number): position of its first byte
- **Returns** (number): the value

### `redraw()`

Makes Illustrator lay out pending text and redraw, and counts it for the timing summary.

### `newLabelFrame(layer, text, size, color, font)`

Creates a centred text label on a layer.

- `layer` (Layer): where to put it
- `text` (string): the label, with lines separated by \r
- `size` (number): font size in points
- `color` (RGBColor): text colour
- `font` (TextFont or null): the font, or null for the default
- **Returns** (TextFrame): the new label

### `setFrameText(tf, text, size, color, font)`

Sets a label's text, font, size, colour and centring.

- `tf` (TextFrame): the label
- `text` (string): its text, with lines separated by \r
- `size` (number): font size in points
- `color` (RGBColor): text colour
- `font` (TextFont or null): the font, or null to leave it

### `sizeFits(sz, lrec)`

Tests whether a label of a given size fits inside its shape at its label point.

- `sz` (Object): { w, h } in SVG units
- `lrec` (Object): the label's record, with pole and rings
- **Returns** (boolean): true if it fits

### `sizeDiag(sz)`

Length of a box's diagonal, used to pick the most compact wrapping.

- `sz` (Object): { w, h }
- **Returns** (number): the length

### `skipTime(t0)`

Leaves time spent waiting in a dialog out of the step being timed.

- `t0` (number): when the dialog opened, in milliseconds

### `markTime(step)`

Ends a timed step and records how long it took.

- `step` (string): the step's name in the summary

### `timingNote()`

Writes the summary's timing line.

- **Returns** (string): the line, starting with a line break

### `label1Font()`

Finds the bold font for label 1, once per run: the bold style of the document's text font, then Myriad Pro Bold, then Arial Bold.

- **Returns** (TextFont or null): the font, or null for the regular one

## Working with the document's art

### `allContainers()`

Lists every group and layer except the script's own.

- **Returns** (Array): groups first, then layers

### `addLayers(layers)`

*Helper inside `allContainers`.* Adds each layer and its sublayers to the list, skipping the script's own.

- `layers` (Layers): the layers to go through

### `normName(n)`

Simplifies a name for comparison: undoes Illustrator's escaping and ignores case.

- `n` (string): a layer or group name
- **Returns** (string): the simplified name

### `shapeCount(c)`

Counts the map shapes in a group or layer.

- `c` (GroupItem or Layer): the container
- **Returns** (number): the count

### `walk(items)`

*Helper inside `shapeCount`.* Counts the shapes among some items, looking inside groups.

- `items` (PageItems): the items

### `findGroup(name, count, not)`

Finds the document's group or layer for an SVG group, by name or else by its number of shapes.

- `name` (string): the SVG group's id
- `count` (number): how many shapes it holds
- `not` (Object or null): a container to leave out
- **Returns** (GroupItem or Layer or null): the container, or null if none or several match

### `isInside(item, container)`

Tests whether an item sits somewhere inside a container.

- `item` (Object): a group, layer or path
- `container` (Object): a group or layer
- **Returns** (boolean): true if it does

### `setContainerHidden(c, hide)`

Hides or shows a group or layer.

- `c` (GroupItem or Layer): the container
- `hide` (boolean): true to hide it

### `containerNames()`

Lists up to 12 groups and layers, for the "could not find the map group" message.

- **Returns** (string): one line each, with shape counts

### `findNamed(group, prefix, out)`

Collects the items in a group whose names start with some text.

- `group` (GroupItem or Layer): where to look
- `prefix` (string): the text
- `out` (Array): receives the items

### `indexIn(list, item)`

Finds an item's position in a list.

- `list` (Array): the list
- `item` (Object): the item
- **Returns** (number): its index, or -1

### `fromAI(x, y)`

Converts a document point to an SVG point.

- `x` (number): x in points
- `y` (number): y in points
- **Returns** (Array): [x, y] in SVG units

### `textLineRects(tf)`

Measures the letters actually drawn, one box per line of text, using a temporary outlined copy.

- `tf` (TextFrame): the label
- **Returns** (Array or null): [{ x0, y0, x1, y1 }] in SVG units, or null if measuring failed

### `walk(it)`

*Helper inside `textLineRects`.* Collects the bounds of every outlined letter.

- `it` (PageItem): a group or path

### `itemRings(item)`

Reads a document path's outline back as rings.

- `item` (PathItem or CompoundPathItem): the path
- **Returns** (Array): rings in SVG units

### `subtractFront(back, front)`

Cuts one path out of another with Pathfinder (Minus Front), keeping a hidden backup. Used only when range_selected_as_dot is false.

- `back` (PathItem or CompoundPathItem): the path to cut
- `front` (PathItem or CompoundPathItem): the path to cut out
- **Returns** (PathItem or CompoundPathItem or null): the result, or null if it failed

### `rgb(setting)`

Makes an Illustrator colour from a colour setting.

- `setting` (string): a colour (see parseColor)
- **Returns** (RGBColor): the colour

### `docBoundsOf(shape)`

Gets an SVG shape's bounds in the document.

- `shape` (Object): an SVG shape
- **Returns** (Array): [left, top, right, bottom] in points

### `collectShapes(items, out)`

Collects closed paths and compound paths, looking inside groups and layers.

- `items` (Array): items or layers
- `out` (Array): receives the paths

### `applyPathStyle(item, st)`

Sets a path's fill, border colour and border width.

- `item` (PathItem or CompoundPathItem): the path
- `st` (Object): { fill, stroke, width }

### `collectLayerItems(layers, out)`

Collects the visible items on visible layers, except the script's own layers.

- `layers` (Layers): the layers
- `out` (Array): receives the items

### `artBounds(items)`

Gets the bounds around several document items.

- `items` (Array): the items
- **Returns** (Array): [left, top, right, bottom] in points

### `svgBounds(list)`

Gets the bounds around several SVG shapes.

- `list` (Array): the shapes
- **Returns** (Object): { minX, minY, maxX, maxY } in SVG units

## Restoring the original art

### `restoreOrSnapshot()`

Restores the original art from the hidden snapshot or, on the first run, takes the snapshot.

- **Returns** (boolean): true if it restored, false if it took the snapshot

### `takeSnapshot()`

Copies all the art to a hidden, locked layer, so later runs can restore it.

### `eachArtLayer(fn)`

Calls a function for every layer and sublayer except the script's own.

- `fn` (Function): called as fn(layer, path) with the layer open for editing

### `walk(layers, prefix)`

*Helper inside `eachArtLayer`.* Goes through layers and their sublayers.

- `layers` (Layers): the layers
- `prefix` (string): path of the parent layer, or ''

### `withLayerOpen(layer, fn)`

Unlocks and shows a layer and its parents while a function runs, then puts them back as they were.

- `layer` (Layer): the layer
- `fn` (Function): what to run

### `removeScriptLayers(keep)`

Deletes the layers that earlier runs added.

- `keep` (Layer or null): a layer to leave alone (the snapshot)

### `inScriptLayer(item)`

Tests whether an item is on one of the script's own layers.

- `item` (PageItem): the item
- **Returns** (boolean): true if it is

### `newLayer(name)`

Adds a named layer on top of the others.

- `name` (string): the layer's name
- **Returns** (Layer): the new layer

## The setup screen

### `showDialog(svgPath, fromSelection)`

Shows the setup screen and checks what was entered.

- `svgPath` (string): SVG to start with, or ''
- `fromSelection` (boolean): true if art was selected, which sets the map's position
- **Returns** (Object or null): the chosen options, or null if cancelled

### `attrRow(label, value)`

*Helper inside `showDialog`.* Adds a labelled attribute field to the Source SVG section.

- `label` (string): the field's label
- `value` (string): its starting value
- **Returns** (EditText): the field

### `nameAttr()`

*Helper inside `showDialog`.* Gets the Name Attribute field's value; a blank field means the default.

- **Returns** (string): the attribute's name

### `geoidAttr()`

*Helper inside `showDialog`.* Gets the GEOID Attribute field's value; a blank field means the default.

- **Returns** (string): the attribute's name

### `stateAttr()`

*Helper inside `showDialog`.* Gets the State Attribute field's value; a blank field means the default.

- **Returns** (string): the attribute's name

### `sourceKey()`

*Helper inside `showDialog`.* Combines the file and attribute fields into one value, to tell whether the district list is out of date.

- **Returns** (string): the combined value

### `loadChoices(path, want)`

*Helper inside `showDialog`.* Fills the district list from an SVG file.

- `path` (string): the SVG's path
- `want` (string or null): GEOID to select if it is listed; otherwise the state's entry is selected

### `currentGeoid()`

*Helper inside `showDialog`.* Gets the GEOID chosen in the list.

- **Returns** (string or null): the GEOID, or null for the whole state

### `browse.onClick()`

*Helper inside `showDialog`.* Lets the user choose the source SVG, then reloads the district list.

### `field.onChange()`

*Helper inside `showDialog`.* Reloads the district list after the SVG or an attribute field changes.

### `outBrowse.onClick()`

*Helper inside `showDialog`.* Lets the user choose the output folder.

### `outputPrefsFile()`

*Helper inside `showDialog`.* Gets the small file that remembers the output folder.

- **Returns** (File): the file, which may not exist yet

### `rememberedOutput()`

*Helper inside `showDialog`.* Gets the output folder to start with: the setting, or else the last one used.

- **Returns** (string): the folder's path, or ''

### `rememberOutput(path)`

*Helper inside `showDialog`.* Remembers an output folder for next time.

- `path` (string): the folder's path

### `autoOr(text)`

*Helper inside `showDialog`.* Reads a number typed in a field.

- `text` (string): the field's text
- **Returns** (number or string): the number, or 'auto' if it isn't above 0

### `row(parent, label, value, chars)`

*Helper inside `showDialog`.* Adds a labelled field to a section.

- `parent` (Object): the section
- `label` (string): the field's label
- `value` (string): its starting value
- `chars` (number): its width in characters
- **Returns** (EditText): the field

### `makeProgress(total)`

Shows a small progress window for a single run.

- `total` (number): how many shapes there are
- **Returns** (Object): { update, close }

### `update(i)`

*Helper inside `makeProgress`.* Moves the progress bar.

- `i` (number): shapes done so far

### `close()`

*Helper inside `makeProgress`.* Closes the progress window.
