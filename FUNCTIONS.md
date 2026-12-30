# Function reference

Every named function in `polylabel-labels.jsx`, grouped by what it does, with the Illustrator functions each one uses. The same documentation sits above each function in the script as [JSDoc](https://jsdoc.app/) comments, often in more detail. For how the parts work together, see the overview in the [README](README.md).

**Terms used below**

- **Ring:** one closed outline. A shape is an array of rings; a ring inside another is a hole.
- **Label point:** where a shape's label starts: its pole of inaccessibility (the point farthest from its edges), its geographic midpoint (the center of its area), a point on its medial axis (the line down its center), a point between two of these, or the result of another method, depending on the method chosen. Names in the code call any of them the pole.
- **SVG units** are the coordinates in the source SVG, with y running down. **Points** are Illustrator's, with y running up.
- **Label 1** is the selected district's label. **Label 2** is every other label.
- **Leader:** a line joining a moved label to its district.
- **Callout:** the label of a selected district that lies inside a range and is shown as a dot.

**Sections**

These follow the script's own sections. Settings has no functions. From "Inside a run" on, the functions are in the script's "Running in Illustrator" section.

- [Illustrator functions used](#illustrator-functions-used)
- [Types](#types)
- [Running the script](#running-the-script)
- [Styling](#styling)
- [Combined algorithms](#combined-algorithms)
- [Geographic midpoint algorithm](#geographic-midpoint-algorithm)
- [Pole of inaccessibility algorithm](#pole-of-inaccessibility-algorithm)
- [Medial axis algorithm](#medial-axis-algorithm)
- [Straight skeleton algorithm](#straight-skeleton-algorithm)
- [Constrained Delaunay triangulation algorithm](#constrained-delaunay-triangulation-algorithm)
- [Common / Shared algorithm methods and functions](#common--shared-algorithm-methods-and-functions)
- [Reading the SVG](#reading-the-svg)
- [Label text](#label-text)
- [Label placement: overlaps and leader lines](#label-placement-overlaps-and-leader-lines)
- [Building the exported SVG](#building-the-exported-svg)
- [Inside a run](#inside-a-run)
- [PNG check, text and timing](#png-check-text-and-timing)
- [Working with the document's art](#working-with-the-documents-art)
- [Restoring the original art](#restoring-the-original-art)
- [The setup screen](#the-setup-screen)

## Illustrator functions used

The script calls these functions, properties and constants from Illustrator and its script engine, ExtendScript. Names link to the community-maintained copy of Adobe's scripting guides at docsforadobe.dev. The calculation functions, in the sections from "Styling" to "Building the exported SVG", use none of them.

The `#target illustrator` line at the top of the script is an ExtendScript [preprocessor directive](https://extendscript.docsforadobe.dev/extendscript-tools-features/preprocessor-directives/#target-name) that makes the script run in Illustrator.

### The Illustrator application

| Name | What the script uses it for | Used by |
|---|---|---|
| [`app.documents`](https://ai-scripting.docsforadobe.dev/jsobjref/Application/#applicationdocuments) | The open documents. Checked to make sure a map is open. | [`polylabelRun`](#polylabelrunpreset) |
| [`app.activeDocument`](https://ai-scripting.docsforadobe.dev/jsobjref/Application/#applicationactivedocument) | The document in front, which is the one that gets labeled. | [`polylabelRun`](#polylabelrunpreset) |
| [`app.open()`](https://ai-scripting.docsforadobe.dev/jsobjref/Application/#applicationopen) | Opens a file. Used to reopen the document after a batch. | [`revertDocument`](#revertdocument) |
| [`app.userInteractionLevel`](https://ai-scripting.docsforadobe.dev/jsobjref/Application/#applicationuserinteractionlevel) | Turns Illustrator's own messages off while the document is reopened. | [`revertDocument`](#revertdocument) |
| [`app.redraw()`](https://ai-scripting.docsforadobe.dev/jsobjref/Application/#applicationredraw) | Makes Illustrator lay out text and update the screen. Text has no reliable size until this runs. | [`redraw`](#redraw), [`driver`](#driver) |
| `app.executeMenuCommand()` | Runs a menu command by its internal name. Used for Pathfinder's Minus Front (`Live Pathfinder Subtract`) and then `expandStyle`, and for View > Fit All in Window (`fitall`). The scripting guide doesn't document this function, so it has no link. | [`subtractFront`](#subtractfrontback-front), [`driver`](#driver) |
| [`app.textFonts, getByName()`](https://ai-scripting.docsforadobe.dev/jsobjref/TextFonts/#textfontsgetbyname) | The installed fonts, searched for a bold font for label 1. | [`label1Font`](#label1font) |

### Documents and layers

| Name | What the script uses it for | Used by |
|---|---|---|
| [`Document.selection`](https://ai-scripting.docsforadobe.dev/jsobjref/Document/#documentselection) | The selected art. It sets the map's position, and is cleared before exporting. | [`polylabelRun`](#polylabelrunpreset), [`subtractFront`](#subtractfrontback-front), [`restoreOrSnapshot`](#restoreorsnapshot) |
| [`Document.fullName`](https://ai-scripting.docsforadobe.dev/jsobjref/Document/#documentfullname) | The document's file, suggested as the source SVG. | [`polylabelRun`](#polylabelrunpreset), [`driver`](#driver) |
| [`Document.saved`](https://ai-scripting.docsforadobe.dev/jsobjref/Document/#documentsaved) | Whether the document has unsaved changes. | [`driver`](#driver) |
| [`Document.close()`](https://ai-scripting.docsforadobe.dev/jsobjref/Document/#documentclose), [`SaveOptions`](https://ai-scripting.docsforadobe.dev/jsobjref/scripting-constants/#saveoptions) | Closes the document without saving, to revert it. | [`revertDocument`](#revertdocument) |
| [`Document.layers`](https://ai-scripting.docsforadobe.dev/jsobjref/Document/#documentlayers) | The document's top-level layers. | [`polylabelRun`](#polylabelrunpreset), [`addLayers`](#addlayerslayers), [`restoreOrSnapshot`](#restoreorsnapshot), [`takeSnapshot`](#takesnapshot), [`walk`](#walklayers-prefix), [`removeScriptLayers`](#removescriptlayerskeep), [`newLayer`](#newlayername) |
| [`Document.groupItems`](https://ai-scripting.docsforadobe.dev/jsobjref/Document/#documentgroupitems) | Every group in the document, searched for the map group. | [`allContainers`](#allcontainers) |
| [`Document.exportFile()`](https://ai-scripting.docsforadobe.dev/jsobjref/Document/#documentexportfile) | Exports the finished map as a PNG. | [`exportPng`](#exportpngfile-options-rect) |
| [`Document.visibleBounds`](https://ai-scripting.docsforadobe.dev/jsobjref/Document/#documentvisiblebounds) | The bounds of all the document's art, used to frame the PNG. | [`polylabelRun`](#polylabelrunpreset) |
| [`Document.artboards`](https://ai-scripting.docsforadobe.dev/jsobjref/Document/#documentartboards), [`getActiveArtboardIndex()`](https://ai-scripting.docsforadobe.dev/jsobjref/Artboards/#artboardsgetactiveartboardindex) | The artboard that gets exported. | [`activeBoard`](#activeboard) |
| [`Artboard.artboardRect`](https://ai-scripting.docsforadobe.dev/jsobjref/Artboard/#artboardartboardrect) | The artboard's position and size, changed during the export to add the blank margin. | [`exportPng`](#exportpngfile-options-rect) |
| [`ExportOptionsPNG24`](https://ai-scripting.docsforadobe.dev/jsobjref/ExportOptionsPNG24/#exportoptionspng24artboardclipping) | The PNG's scale, transparency, anti-aliasing and cropping. | [`polylabelRun`](#polylabelrunpreset) |
| [`Layers.add()`](https://ai-scripting.docsforadobe.dev/jsobjref/Layers/#layersadd) | Adds a layer for labels, leaders, dots or the snapshot. | [`restoreOrSnapshot`](#restoreorsnapshot), [`takeSnapshot`](#takesnapshot), [`newLayer`](#newlayername) |
| [`Layer.visible, Layer.locked`](https://ai-scripting.docsforadobe.dev/jsobjref/Layer/#layervisible) | Shows, hides, locks or unlocks a layer. | [`setContainerHidden`](#setcontainerhiddenc-hide), [`collectLayerItems`](#collectlayeritemslayers-out), [`takeSnapshot`](#takesnapshot), [`withLayerOpen`](#withlayeropenlayer-fn), [`removeScriptLayers`](#removescriptlayerskeep) |
| [`Layer.remove()`](https://ai-scripting.docsforadobe.dev/jsobjref/Layer/#layerremove) | Deletes one of the script's layers. | [`polylabelRun`](#polylabelrunpreset), [`removeScriptLayers`](#removescriptlayerskeep) |

### Paths, groups and other art

| Name | What the script uses it for | Used by |
|---|---|---|
| [`PageItem.typename`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemtypename) | The kind of object, such as `PathItem`, `GroupItem` or `Layer`. | [`polylabelRun`](#polylabelrunpreset), [`walk`](#walkitems), [`shapeCount`](#shapecountc), [`isInside`](#isinsideitem-container), [`setContainerHidden`](#setcontainerhiddenc-hide), [`containerNames`](#containernames), [`findNamed`](#findnamedgroup-prefix-out), [`walk`](#walkit), [`itemRings`](#itemringsitem), [`subtractFront`](#subtractfrontback-front), [`collectShapes`](#collectshapesitems-out), [`applyPathStyle`](#applypathstyleitem-st), [`takeSnapshot`](#takesnapshot), [`withLayerOpen`](#withlayeropenlayer-fn), [`inScriptLayer`](#inscriptlayeritem) |
| [`Layer.pageItems, GroupItem.pageItems`](https://ai-scripting.docsforadobe.dev/jsobjref/Layer/#layerpageitems) | The art inside a layer or group. | [`polylabelRun`](#polylabelrunpreset), [`walk`](#walkitems), [`findNamed`](#findnamedgroup-prefix-out), [`walk`](#walkit), [`subtractFront`](#subtractfrontback-front), [`collectShapes`](#collectshapesitems-out), [`collectLayerItems`](#collectlayeritemslayers-out), [`restoreOrSnapshot`](#restoreorsnapshot), [`takeSnapshot`](#takesnapshot) |
| [`PageItem.geometricBounds`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemgeometricbounds) | An item's bounds without its border: left, top, right, bottom. | [`polylabelRun`](#polylabelrunpreset), [`walk`](#walkit), [`artBounds`](#artboundsitems) |
| [`PageItem.hidden`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemhidden) | Whether an item is hidden. | [`polylabelRun`](#polylabelrunpreset), [`setContainerHidden`](#setcontainerhiddenc-hide), [`subtractFront`](#subtractfrontback-front), [`collectShapes`](#collectshapesitems-out), [`collectLayerItems`](#collectlayeritemslayers-out), [`takeSnapshot`](#takesnapshot) |
| [`PageItem.locked`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemlocked) | Whether an item is locked. | [`polylabelRun`](#polylabelrunpreset), [`restoreOrSnapshot`](#restoreorsnapshot) |
| [`PageItem.parent`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemparent) | The group or layer that holds an item. | [`isInside`](#isinsideitem-container), [`subtractFront`](#subtractfrontback-front), [`withLayerOpen`](#withlayeropenlayer-fn), [`inScriptLayer`](#inscriptlayeritem) |
| [`PageItem.selected`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemselected) | Selects an item, so that a menu command acts on it. | [`subtractFront`](#subtractfrontback-front) |
| [`PathItem.duplicate()`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitemduplicate) | Copies an item. Groups and text have the same method. | [`polylabelRun`](#polylabelrunpreset), [`textLineRects`](#textlinerectstf), [`subtractFront`](#subtractfrontback-front), [`restoreOrSnapshot`](#restoreorsnapshot), [`takeSnapshot`](#takesnapshot) |
| [`PathItem.move()`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitemmove) | Moves an item to another place in the layers. Groups have the same method. | [`subtractFront`](#subtractfrontback-front) |
| [`PathItem.remove()`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitemremove) | Deletes an item. Groups and text have the same method. | [`polylabelRun`](#polylabelrunpreset), [`label1Font`](#label1font), [`textLineRects`](#textlinerectstf), [`subtractFront`](#subtractfrontback-front), [`restoreOrSnapshot`](#restoreorsnapshot), [`takeSnapshot`](#takesnapshot) |
| [`zOrder()`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitemzorder) | Moves art or a layer to the front or back. | [`polylabelRun`](#polylabelrunpreset), [`takeSnapshot`](#takesnapshot) |
| [`PageItem.translate()`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemtranslate) | Moves an item by a distance. Used to put labels in place. | [`polylabelRun`](#polylabelrunpreset) |
| [`GroupItems.add()`](https://ai-scripting.docsforadobe.dev/jsobjref/GroupItems/#groupitemsadd) | Creates a group. | [`subtractFront`](#subtractfrontback-front) |
| [`PathItems.add()`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItems/#pathitemsadd) | Creates an empty path, used for a leader. | [`polylabelRun`](#polylabelrunpreset) |
| [`PathItem.setEntirePath()`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitemsetentirepath) | Sets a path's points, used for a leader's two ends. | [`polylabelRun`](#polylabelrunpreset) |
| [`PathItems.ellipse()`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItems/#pathitemsellipse) | Draws a circle, used for dots. | [`polylabelRun`](#polylabelrunpreset) |
| [`CompoundPathItem.pathItems`](https://ai-scripting.docsforadobe.dev/jsobjref/CompoundPathItem/#compoundpathitempathitems) | The separate outlines of a compound path. | [`itemRings`](#itemringsitem), [`applyPathStyle`](#applypathstyleitem-st) |
| [`PathItem.pathPoints`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitempathpoints) | A path's points. | [`itemRings`](#itemringsitem) |
| [`PathPoint.anchor`](https://ai-scripting.docsforadobe.dev/jsobjref/PathPoint/#pathpointanchor) | The position of a path point. | [`itemRings`](#itemringsitem) |
| [`PathItem.closed, clipping, guides`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitemclosed) | Tell map shapes apart from open lines, clipping masks and guides. | [`walk`](#walkitems), [`collectShapes`](#collectshapesitems-out), [`collectLayerItems`](#collectlayeritemslayers-out) |
| [`PathItem.fillColor, strokeColor, strokeWidth, strokeCap`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitemfillcolor) | A path's fill and border. | [`polylabelRun`](#polylabelrunpreset), [`applyPathStyle`](#applypathstyleitem-st) |
| [`RGBColor`](https://ai-scripting.docsforadobe.dev/jsobjref/RGBColor/#rgbcolorred) | A color made from red, green and blue. | [`polylabelRun`](#polylabelrunpreset), [`rgb`](#rgbsetting) |

### Text

| Name | What the script uses it for | Used by |
|---|---|---|
| [`TextFrameItems.add()`](https://ai-scripting.docsforadobe.dev/jsobjref/TextFrameItems/#textframeitemsadd) | Creates a text label. | [`newLabelFrame`](#newlabelframelayer-text-size-color-font), [`label1Font`](#label1font) |
| [`TextFrameItem.contents`](https://ai-scripting.docsforadobe.dev/jsobjref/TextFrameItem/#textframeitemcontents) | A label's text. `\r` starts a new line. | [`setFrameText`](#setframetexttf-text-size-color-font), [`label1Font`](#label1font), [`textLineRects`](#textlinerectstf) |
| [`TextRange.characterAttributes`](https://ai-scripting.docsforadobe.dev/jsobjref/TextRange/#textrangecharacterattributes) | Font, size and color of text. | [`polylabelRun`](#polylabelrunpreset), [`setFrameText`](#setframetexttf-text-size-color-font), [`label1Font`](#label1font) |
| [`TextRange.paragraphAttributes`](https://ai-scripting.docsforadobe.dev/jsobjref/TextRange/#textrangeparagraphattributes) | Paragraph settings, used to center labels. | [`setFrameText`](#setframetexttf-text-size-color-font) |
| [`TextFrameItem.createOutline()`](https://ai-scripting.docsforadobe.dev/jsobjref/TextFrameItem/#textframeitemcreateoutline) | Turns text into paths. A temporary copy is outlined to measure the letters. | [`textLineRects`](#textlinerectstf) |

### Constants

| Name | What the script uses it for | Used by |
|---|---|---|
| [`ElementPlacement`](https://ai-scripting.docsforadobe.dev/jsobjref/scripting-constants/#elementplacement) | Where a copied or moved item goes. | [`polylabelRun`](#polylabelrunpreset), [`subtractFront`](#subtractfrontback-front), [`restoreOrSnapshot`](#restoreorsnapshot), [`takeSnapshot`](#takesnapshot) |
| [`ZOrderMethod`](https://ai-scripting.docsforadobe.dev/jsobjref/scripting-constants/#zordermethod) | Bring to front or send to back. | [`polylabelRun`](#polylabelrunpreset), [`takeSnapshot`](#takesnapshot) |
| [`Justification`](https://ai-scripting.docsforadobe.dev/jsobjref/scripting-constants/#justification) | Text alignment. | [`setFrameText`](#setframetexttf-text-size-color-font) |
| [`StrokeCap`](https://ai-scripting.docsforadobe.dev/jsobjref/scripting-constants/#strokecap) | The shape of a line's ends. | [`polylabelRun`](#polylabelrunpreset) |
| [`StrokeJoin`](https://ai-scripting.docsforadobe.dev/jsobjref/scripting-constants/#strokejoin) | The shape of a border's corners. | [`applyPathStyle`](#applypathstyleitem-st) |
| [`ExportType`](https://ai-scripting.docsforadobe.dev/jsobjref/scripting-constants/#exporttype) | The export file type. | [`exportPng`](#exportpngfile-options-rect) |

### ScriptUI and ExtendScript

| Name | What the script uses it for | Used by |
|---|---|---|
| [`Window`](https://extendscript.docsforadobe.dev/user-interface-tools/window-object/) | The setup screen and the progress windows. | [`showDialog`](#showdialogsvgpath-fromselection), [`makeProgress`](#makeprogresstotal), [`driver`](#driver) |
| [`Window.show(), update(), close()`](https://extendscript.docsforadobe.dev/user-interface-tools/window-object/#show) | Opens, refreshes or closes a window. | [`showDialog`](#showdialogsvgpath-fromselection), [`makeProgress`](#makeprogresstotal), [`update`](#updatei), [`close`](#close), [`driver`](#driver) |
| [`add() for controls`](https://extendscript.docsforadobe.dev/user-interface-tools/types-of-controls/) | Adds a panel, field, checkbox, list, button or progress bar. | [`showDialog`](#showdialogsvgpath-fromselection), [`attrRow`](#attrrowlabel-value-tip), [`row`](#rowparent-label-value-chars-tip), [`makeProgress`](#makeprogresstotal), [`driver`](#driver) |
| [`alert()`](https://extendscript.docsforadobe.dev/extendscript-tools-features/user-notification-dialogs/#alert) | Shows a message. | [`polylabelRun`](#polylabelrunpreset), [`say`](#saymsg), [`showDialog`](#showdialogsvgpath-fromselection), [`driver`](#driver) |
| [`confirm()`](https://extendscript.docsforadobe.dev/extendscript-tools-features/user-notification-dialogs/#confirm) | Asks a yes-or-no question. | [`polylabelRun`](#polylabelrunpreset), [`showDialog`](#showdialogsvgpath-fromselection) |
| [`File`](https://extendscript.docsforadobe.dev/file-system-access/file-object/) | A file on disk. | [`polylabelRun`](#polylabelrunpreset), [`loadChoices`](#loadchoicespath-want), [`showDialog`](#showdialogsvgpath-fromselection), [`outputPrefsFile`](#outputprefsfile), [`driver`](#driver) |
| [`File.open(), read(), write(), seek(), close()`](https://extendscript.docsforadobe.dev/file-system-access/file-object/#fileopen) | Reads or writes a file. | [`polylabelRun`](#polylabelrunpreset), [`pngInfo`](#pnginfof), [`loadChoices`](#loadchoicespath-want), [`rememberedOutput`](#rememberedoutput), [`rememberOutput`](#rememberoutputpath), [`driver`](#driver) |
| [`File.copy(), remove()`](https://extendscript.docsforadobe.dev/file-system-access/file-object/#filecopy) | Copies or deletes a file. Used to check a PNG before saving it under its final name. | [`polylabelRun`](#polylabelrunpreset) |
| [`File.saveDlg()`](https://extendscript.docsforadobe.dev/file-system-access/file-object/#filesavedlg) | Asks where to save the PNG. | [`polylabelRun`](#polylabelrunpreset) |
| [`File.openDialog()`](https://extendscript.docsforadobe.dev/file-system-access/file-object/#fileopendialog) | Asks for the source SVG. | [`browse.onClick`](#browseonclick) |
| [`Folder`](https://extendscript.docsforadobe.dev/file-system-access/folder-object/) | Folders on disk, including the temporary and user settings folders, and the output folder picker. | [`polylabelRun`](#polylabelrunpreset), [`outBrowse.onClick`](#outbrowseonclick), [`showDialog`](#showdialogsvgpath-fromselection), [`outputPrefsFile`](#outputprefsfile) |
| [`$.os`](https://extendscript.docsforadobe.dev/extendscript-tools-features/dollar-object/#os) | The operating system, which decides the Save dialog's file filter. | [`polylabelRun`](#polylabelrunpreset) |

## Types

The function entries below use these names for the script's own data. `[]` after a type means an array of them. Types such as `PathItem`, `Layer` and `File` are Illustrator's and ExtendScript's own.

### Type: `Point`

One position, as [x, y].

### Type: `Ring`

One closed outline. A ring inside another ring is a hole.

### Type: `Rings`

All the outlines of a shape.

### Type: `Segment`

A straight line, as [x1, y1, x2, y2]. A leader starts at its label's end.

### Type: `Matrix`

An SVG transform, as [a, b, c, d, e, f].

### Type: `Bounds`

Bounds in an Illustrator document, as [left, top, right, bottom] in points.

### Type: `Pole`

A label point: where a shape's label starts. It is inside the shape, except that the midpoint method can put it outside.

- `x` (number): x
- `y` (number): y
- `distance` (number): distance to the nearest edge
- `replaced` (boolean, optional): true if the method's first choice was outside the shape or too close to its edge (or, for Weighted, its line was), so another point was used

### Type: `Cell`

A square being searched by polylabel.

- `x` (number): center x
- `y` (number): center y
- `h` (number): half its size
- `d` (number): signed distance from its center to the shape's edge
- `max` (number): best distance any point in it could have
- `near` (number, optional): index of the edge nearest its center

### Type: `Shape`

One path of the source SVG.

- `attr` (string or null): its label text (Name Attribute)
- `geoid` (string or null): its GEOID, or null for a range
- `group` (string): id of the group it is in, or ''
- `rings` (Rings): its outlines in SVG units
- `poleMemo` (Object, optional): its label point, once found (see shapePole)
- `roomMemo` (Object, optional): its room, once found (see shapeRoom)

### Type: `SplitShapes`

The SVG's paths, sorted into map and hidden.

- `map` (Shape[]): the paths shown on the map
- `hidden` (Shape[]): the hidden full set of districts
- `rangeGroupId` (string or null): id of the map group in a combined SVG
- `hiddenGroupId` (string or null): id of the hidden group

### Type: `SelectedInfo`

The selected district and where it was found.

- `shape` (Shape): its shape
- `fromHidden` (boolean): true if it is only in the hidden group
- `range` (Shape or null, optional): the range that contains it
- `number` (number or null, optional): its district number

### Type: `Choice`

One entry of the setup screen's district list.

- `value` (string or null): the GEOID, or null for the whole state
- `statefp` (string, optional): the state's FIPS code (first entry only)
- `text` (string, optional): the text shown

### Type: `Size`

The size of a label's box.

- `w` (number): width
- `h` (number): height

### Type: `Box`

A box, by its center and half sizes.

- `x` (number): center x
- `y` (number): center y
- `hw` (number): half its width
- `hh` (number): half its height

### Type: `TextRect`

The box around one line of text, in SVG units.

- `x0` (number): left
- `y0` (number): top
- `x1` (number): right
- `y1` (number): bottom

### Type: `LabelVersion`

One way of wrapping a label.

- `w` (number): width
- `h` (number): height
- `lines` (number): how many lines
- `text` (string[]): the lines

### Type: `LabelItem`

A label to place, in SVG units.

- `x` (number): label point x
- `y` (number): label point y
- `w` (number): width
- `h` (number): height
- `rings` (Rings): its shape's outlines
- `area` (number): its shape's area
- `fixed` (boolean): true for the selected label, which is placed first
- `callout` (boolean): true if its district is shown only as a dot
- `alts` (LabelVersion[] or null): its wrappings, fewest lines first
- `alt` (number): index of the wrapping in use
- `bounds` (number[], optional): its shape's bounds, once worked out
- `spots` (Array, optional): possible spots on its shape, once worked out
- `firstPick` (Object, optional): the selected label's spot, once worked out
- `away` (boolean, optional): true for a range label that goes outside its range
- `awayAlt` (number, optional): index of the wrapping to use there
- `minScale` (number, optional): with MyCD: the smallest size it may take, as a share of full size

### Type: `Placement`

Where a label goes.

- `x` (number): center x
- `y` (number): center y
- `where` (string): 'pole' (on its label point), 'inside' (wholly inside its shape), 'boundary' (only its center inside), 'outside' or 'unresolved' (no clear spot). Also 'beside' (the selected label next to its dot or, with MyCD, its district) and, with MyCD, 'hidden'
- `leader` (Segment or null): its leader line
- `scale` (number, optional): size to use, 1 = full size
- `alt` (number, optional): index of the wrapping to use
- `crossing` (boolean, optional): true if its leader crosses another label
- `blank` (boolean, optional): true if it covers no district
- `away` (boolean, optional): true for a range label placed outside its range
- `aimed` (boolean, optional): true if the leader's start was chosen to run through a gap
- `cost` (number, optional): how that spot was rated; lower is better

### Type: `PlacementOptions`

Options for resolveLabels, with lengths in SVG units.

- `gap` (number): clear space between labels
- `maxR` (number): how far to search
- `vertical` (number): how many times its length a vertical move counts
- `obstacles` (Box[] or null): boxes no label may cover
- `shrink` (number): most a label may shrink (0.07 = 7%)
- `minLeader` (number): shortest leader allowed
- `preferBlank` (boolean): callouts prefer blank areas
- `leaderRoom` (number, optional): space the selected label's leader tries to keep from other labels; 0 = take the nearest spot
- `besideDot` (boolean, optional): put a callout right beside its dot if there is room
- `arrowDepth` (number, optional): how far inside a range the arrow from its label ends
- `minArrow` (number, optional): shortest such arrow
- `blankReach` (number): how many times further to look for a blank area
- `bounds` (Object, optional): the area labels must stay inside { minX, minY, maxX, maxY }, so the margin is blank (see `labelArea`)
- `minOnDistrict` (number, optional): for `placeWithoutLeaders`: the least share of a label that must be on its own district (0.5 = half)
- `minOnRange` (number, optional): the same for a range label that has no spot at that share
- `passes` (number, optional): most passes to try

### Type: `LabelRecord`

A label being created, with its text frame. Only the main properties are listed.

- `kind` (number): 1 or 2
- `key` (string): its parent key
- `pole` (Pole): its label point
- `rings` (Rings): its shape's outlines
- `tf` (TextFrame): its text frame
- `versions` (Array): its wrappings, as lists of lines
- `exp` (Object): its entry in the exported SVG

### Type: `PathStyle`

How a map path is drawn.

- `fill` (RGBColor): fill color
- `stroke` (RGBColor): border color
- `width` (number): border width in points

### Type: `CssSettings`

Values for the exported SVG's style block. Colors are CSS colors; sizes are in points.

- `defFill` (string): default fill
- `defStroke` (string): default border color
- `defWidth` (number): default border width
- `selFill` (string): selected fill
- `selStroke` (string): selected border color
- `selWidth` (number): selected border width
- `selInside` (boolean, optional): true to keep the selected border inside the district
- `defLabel` (string): label 2 color
- `selLabel` (string): label 1 color
- `fontSize` (number): full label size
- `bold` (boolean): true for a bold label 1
- `italic` (boolean, optional): true for label 1 in italics
- `selScale` (number, optional): label 1's size, as a multiple of the full label size
- `fontFamily` (string): CSS font list
- `shrink` (number): most a label may shrink
- `sizes` (number[], optional): the other sizes used, as shares of full size
- `leaderColor` (string or null): color for every leader, or null to match the labels
- `leaderWidth` (number or null): width for every leader, or null to match the borders

### Type: `ExportData`

Everything drawn in the exported SVG. Positions are in SVG units and dot radii in points.

- `box` (Object): the map's bounds: { minX, minY, maxX, maxY }
- `frame` (Object, optional): the area the file shows, in the same form (see `marginFrame`); `box` if left out
- `scale` (number): points per SVG unit
- `title` (string): the SVG's title
- `css` (CssSettings): styling
- `paths` (Object[]): districts: { classes, geoid, name, rings }
- `labels` (Object[]): labels: { classes, geoid, name, x, y, lines }
- `leaders` (Object[], optional): leader lines: { classes, x1, y1, x2, y2 }, and for one with an arrowhead, arrow: its three corners as [x, y] points
- `markers` (Object[], optional): district dots: { classes, geoid, name, x, y, r }
- `dots` (Object[], optional): label point dots: { x, y, r }

### Type: `RunOptions`

The choices made in the setup screen. Sizes can be 'auto'.

- `svgPath` (string): the source SVG
- `attr` (string): Name Attribute
- `geoidAttr` (string): GEOID Attribute
- `geoid` (string or null): selected GEOID, or null for the whole state
- `statefp` (string): the state's FIPS code
- `automate` (boolean): true to run every entry
- `outputFolder` (string): output folder, or ''
- `choices` (Choice[]): the district list
- `pointMethod` (string): how label points are found: the id of an entry in `LABEL_POINT_METHODS`
- `pointWeight` (number): Weighted: how far from the medial axis point to the pole, 0 to 100
- `style` (boolean): color the map paths
- `re1` (RegExp): label 1 regex
- `re2` (RegExp): label 2 regex
- `trimZeros1` (boolean): trim zeros in label 1
- `trimZeros2` (boolean): trim zeros in label 2
- `wrap` (boolean): let label 1 wrap
- `fontSize` (number or string): label size in points
- `precision` (number or string): polylabel precision in points
- `dot` (boolean): draw a dot at every label point
- `dotSize` (number or string): that dot's diameter in points
- `exportSvg` (boolean): save the SVG
- `exportPng` (boolean): save the PNG
- `fontScale` (number): what the label font size is multiplied by: 1, or `mycd_font_scale` with MyCD ticked
- `hideLabels` (boolean): with MyCD ticked: no leader lines, and labels without a clear spot on their own district are hidden
- `canvas` (Object or null): with MyCD ticked, the shape { width, height } the exported files are expanded to; otherwise null
- `pngMaxWidth` (number): the PNG's maximum width in pixels
- `pngMaxHeight` (number): the PNG's maximum height in pixels
- `automated` (boolean, optional): set by the driver: no dialogs or alerts
- `restoreOnly` (boolean, optional): set by the driver after a batch: put the original art back, remove everything the script added, and stop
- `cache` (Object, optional): set by the driver: { shapes }, the parsed SVG shared by a batch

### Type: `ContrastCheck`

The result of a W3C contrast check (see `checkContrast`).

- `total` (number): labels checked
- `failed` (number): labels below 4.5:1
- `lowest` (number or null): the lowest ratio, or null with no labels
- `groups` (Object[]): labels with the same text color and background, lowest ratio first: { ratio, color, on, names }

### Type: `RunResult`

What an automated run reports to the driver.

- `problems` (string[]): anything that went wrong
- `summary` (string): the full summary
- `line` (string): a one-line summary
- `contrast` (ContrastCheck, optional): the map's W3C contrast check

## Running the script

### `polylabelRun(preset)`

Does one complete labeling run: restores the original art, shows the setup screen (unless given a preset), reads the SVG, colors the map, places the labels, saves the files and reports a summary. The settings and every function except the driver live inside it.

- `preset` (RunOptions or null): null for an interactive run, or the options of an automated run
- **Returns** (Object or RunResult or undefined): { automate: RunOptions } when Automate was ticked; a RunResult from an automated run; otherwise nothing
- **Throws** (Object): { polylabelAbort, message } when an automated run can't continue
- **Illustrator:** [`app.documents`](https://ai-scripting.docsforadobe.dev/jsobjref/Application/#applicationdocuments), [`alert()`](https://extendscript.docsforadobe.dev/extendscript-tools-features/user-notification-dialogs/#alert), [`app.activeDocument`](https://ai-scripting.docsforadobe.dev/jsobjref/Application/#applicationactivedocument), [`confirm()`](https://extendscript.docsforadobe.dev/extendscript-tools-features/user-notification-dialogs/#confirm), [`Document.selection`](https://ai-scripting.docsforadobe.dev/jsobjref/Document/#documentselection), [`PageItem.typename`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemtypename), [`Document.fullName`](https://ai-scripting.docsforadobe.dev/jsobjref/Document/#documentfullname), [`File`](https://extendscript.docsforadobe.dev/file-system-access/file-object/), [`File.open(), read(), write(), seek(), close()`](https://extendscript.docsforadobe.dev/file-system-access/file-object/#fileopen), [`PathItem.remove()`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitemremove), [`PageItem.hidden`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemhidden), [`Document.layers`](https://ai-scripting.docsforadobe.dev/jsobjref/Document/#documentlayers), [`RGBColor`](https://ai-scripting.docsforadobe.dev/jsobjref/RGBColor/#rgbcolorred), [`PageItem.geometricBounds`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemgeometricbounds), [`zOrder()`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitemzorder), [`ZOrderMethod`](https://ai-scripting.docsforadobe.dev/jsobjref/scripting-constants/#zordermethod), [`PathItem.duplicate()`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitemduplicate), [`ElementPlacement`](https://ai-scripting.docsforadobe.dev/jsobjref/scripting-constants/#elementplacement), [`PageItem.locked`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemlocked), [`PathItems.ellipse()`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItems/#pathitemsellipse), [`PathItem.fillColor, strokeColor, strokeWidth, strokeCap`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitemfillcolor), [`PageItem.translate()`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemtranslate), [`TextRange.characterAttributes`](https://ai-scripting.docsforadobe.dev/jsobjref/TextRange/#textrangecharacterattributes), [`PathItems.add()`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItems/#pathitemsadd), [`PathItem.setEntirePath()`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitemsetentirepath), [`StrokeCap`](https://ai-scripting.docsforadobe.dev/jsobjref/scripting-constants/#strokecap), [`Layer.remove()`](https://ai-scripting.docsforadobe.dev/jsobjref/Layer/#layerremove), [`Layer.pageItems, GroupItem.pageItems`](https://ai-scripting.docsforadobe.dev/jsobjref/Layer/#layerpageitems), [`File.saveDlg()`](https://extendscript.docsforadobe.dev/file-system-access/file-object/#filesavedlg), [`$.os`](https://extendscript.docsforadobe.dev/extendscript-tools-features/dollar-object/#os), [`Folder`](https://extendscript.docsforadobe.dev/file-system-access/folder-object/), [`ExportOptionsPNG24`](https://ai-scripting.docsforadobe.dev/jsobjref/ExportOptionsPNG24/#exportoptionspng24artboardclipping), [`Document.visibleBounds`](https://ai-scripting.docsforadobe.dev/jsobjref/Document/#documentvisiblebounds), [`File.copy(), remove()`](https://extendscript.docsforadobe.dev/file-system-access/file-object/#filecopy)

### `driver`

An unnamed function that runs as soon as the script loads. Does one interactive run and, if Automate was ticked, one automated run per entry in the list, with a progress window, a log file and a final message. A batch ends with the document put back as it was and fitted in the window.

- **Illustrator:** [`File`](https://extendscript.docsforadobe.dev/file-system-access/file-object/), [`Window`](https://extendscript.docsforadobe.dev/user-interface-tools/window-object/), [`add() for controls`](https://extendscript.docsforadobe.dev/user-interface-tools/types-of-controls/), [`Window.show(), update(), close()`](https://extendscript.docsforadobe.dev/user-interface-tools/window-object/#show), [`File.open(), read(), write(), seek(), close()`](https://extendscript.docsforadobe.dev/file-system-access/file-object/#fileopen), [`alert()`](https://extendscript.docsforadobe.dev/extendscript-tools-features/user-notification-dialogs/#alert)

### `dateText(d)`

*Helper inside the driver.* Writes a date and time for the log without the time zone, which hints at a location.

- `d` (Date): the date
- **Returns** (string): such as "2026-12-23 09:05"

### `two(n)`

*Helper inside `dateText`.* Writes a number with at least two digits.

- `n` (number): the number
- **Returns** (string): such as "05"

### `cleanLog(text)`

*Helper inside the driver.* Removes personal and system details from the log: folder paths are cut down to the file name, and the names of the user's account and computer are taken out wherever they appear.

- `text` (string): the log
- **Returns** (string): the cleaned log

### `literal(s)`

*Helper inside `cleanLog`.* Escapes text so a regular expression matches it exactly.

- `s` (string): the text
- **Returns** (string): the escaped text

### `ratioText(ratio)`

*Helper inside the driver.* Words a contrast ratio for the log, rounded down so it never reads as better than it is.

- `ratio` (number): the ratio
- **Returns** (string): such as "8.5:1 (AAA)"

### `revertDocument()`

*Helper inside the driver.* Puts the document back as it was before the batch. If it matched its file when the script started, the file is closed without saving and opened again. Otherwise it had changes that aren't in the file, so they are kept: the original art is restored from the hidden copy, and the script's layers are removed.

- **Returns** (string): what was done, for the final message
- **Illustrator:** [`Document.close()`](https://ai-scripting.docsforadobe.dev/jsobjref/Document/#documentclose), [`app.open()`](https://ai-scripting.docsforadobe.dev/jsobjref/Application/#applicationopen), [`app.userInteractionLevel`](https://ai-scripting.docsforadobe.dev/jsobjref/Application/#applicationuserinteractionlevel)

## Styling

### `parseColor(s)`

Reads a color setting: black, white, or a hex value with three or six digits. Throws an error for anything else.

- `s` (string): the setting
- **Returns** (number[]): [red, green, blue], each 0 to 255
- **Throws** (Error): if the setting isn't a color

### `hexColor(setting)`

Converts a color setting to CSS form.

- `setting` (string): a color (see parseColor)
- **Returns** (string): such as "#7ea9d6"
- **Throws** (Error): if the setting isn't a color

### `relativeLuminance(setting)`

Works out a color's relative luminance, as WCAG 2 defines it.

- `setting` (string): a color (see parseColor)
- **Returns** (number): 0 for black to 1 for white

### `contrastRatio(a, b)`

Works out the WCAG 2 contrast ratio of two colors.

- `a` (string): a color (see parseColor)
- `b` (string): the other color
- **Returns** (number): 1 (no contrast) to 21 (black on white)

### `contrastText(ratio)`

Words a contrast ratio for the run summary, with the WCAG 2 level it meets for text of any size.

- `ratio` (number): the contrast ratio
- **Returns** (string): such as "8.5:1 (AAA)"

### `mycdFontSize(fontSize, unitsPerPx)`

Raises the MyCD font size if the text would come out smaller than its contrast allows. Both labels are counted against the unselected fill, the background with the least contrast, so every map of a state gets the same size.

- `fontSize` (number): the font size, in any unit
- `unitsPerPx` (number): how many of those units one pixel of the PNG is
- **Returns** (number): the font size to use, in the same unit

### `smallestScale(ratio, fullPx)`

Works out how small a MyCD label may be, from its contrast ratio.

- `ratio` (number): the label's lowest WCAG 2 contrast ratio
- `fullPx` (number): its full font size in pixels of the PNG
- **Returns** (number): the smallest size to use, as a share of full size: 1 = never smaller

### `colorsBehind(box, shapes, page)`

Lists the colors behind a label: the fill of every district it touches, and the page color if part of it is off the map.

- `box` (Box): the label's box
- `shapes` (Object[]): the drawn districts: { rings, fill, minX, minY, maxX, maxY }
- `page` (string): the page color
- **Returns** (string[]): the colors, each once

### `add(color)`

*Helper inside `colorsBehind`.* Adds a color to the list if it isn't there yet.

- `color` (string): the color

### `checkContrast(labels, shapes, page)`

Checks every label's text color against the colors behind it, as WCAG 2.2 success criterion 1.4.3 (level AA) describes. Every label has to reach the 4.5:1 needed by normal text, even if it is large enough for the 3:1 rule, because a map may be shown smaller than it was saved.

- `labels` (Object[]): the labels as drawn: { name, color, box }
- `shapes` (Object[]): the drawn districts: { rings, fill }
- `page` (string): the page color behind the map
- **Returns** (ContrastCheck): the results

### `contrastSummary(check)`

Words a contrast check's result, naming any labels that fail.

- `check` (ContrastCheck): the results
- **Returns** (string): such as "W3C contrast check: all 34 labels pass level AA. Lowest ratio 4.7:1 (AA)."

### `contrastGroupText(g)`

Words one group of a contrast check: labels with the same text color and background.

- `g` (Object): the group: { ratio, color, on, names }
- **Returns** (string): such as "8.5:1 (AAA), black on 7ea9d6: 1, 2, 3"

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

### `autoLabelSizes(mapWidthPt, small)`

Works out the 'auto' sizes from the map's width, so labels look the same at any map size.

'auto' sizes that grow with the map, so labels read the same whatever size Illustrator gave the map when it opened the SVG (FME SVGs often open several thousand points wide). Reference: a 600 pt-wide map gets 15.5 pt labels, the size on the Census Bureau's maps (MyCD: 12.75 pt, before mycd_font_scale), a 1.5 pt dot and 0.25 pt polylabel precision.

- `mapWidthPt` (number): the map's width in points
- `small` (boolean, optional): true for MyCD
- **Returns** (Object): { font, dot, precision } in points

### `r(v, step)`

*Helper inside `autoLabelSizes`.* Rounds a size to a multiple of a step, and to at least one step.

- `v` (number): the size
- `step` (number): the step
- **Returns** (number): the rounded size

### `labelShare(selected, range, room, fontSize)`

Works out a label's size as a share of the font size: larger for the selected district, smaller for a district too tight for full-size text.

- `selected` (boolean): true for the selected district
- `range` (boolean): true for a range
- `room` (number): distance from the shape's widest spot to its nearest edge
- `fontSize` (number): the font size, in the same units as room
- **Returns** (number): the share, 1 = the font size

### `pngFitScale(width, height, maxWidth, maxHeight)`

Works out the scale that makes a PNG as large as fits inside a maximum width and height. The same scale is used both ways, so the proportions don't change.

- `width` (number): the drawing's width in points
- `height` (number): the drawing's height in points
- `maxWidth` (number): the PNG's maximum width in pixels
- `maxHeight` (number): the PNG's maximum height in pixels
- **Returns** (number): the scale in percent (100 = one pixel per point), at most the 776 that Illustrator allows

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

### `buildCss(css)`

Builds the exported SVG's style block from the colors, widths and font settings.

- `css` (CssSettings): the values to use
- **Returns** (string): the CSS rules

## Combined algorithms

### `selectivePoint(rings, pole)`

Selective: the horizontal midpoint of the medial axis (see `medialHorizontalMidpoint`), or the pole of inaccessibility where that is too close to the shape's edge (see `farEnough`). 

- `rings` (Rings): the shape's outlines
- `pole` (Pole): the shape's pole of inaccessibility
- **Returns** (Pole): the label point, with replaced = true if it is the pole

### `hybridPoint(rings, pole)`

Hybrid: the geographic midpoint, or where that is unsuitable, the nearest suitable point to it on the line to the pole of inaccessibility (see `pointTowardPole`).

- `rings` (Rings): the shape's outlines
- `pole` (Pole): the shape's pole of inaccessibility
- **Returns** (Pole): the label point, with replaced = true if it isn't the midpoint

### `pointTowardPole(mid, pole, rings)`

Finds the nearest point to a shape's midpoint that is inside the shape and far enough from its edges, on the straight line from the midpoint to the pole of inaccessibility. Far enough means at least `selective_min_clearance` times the pole's distance to the nearest edge.

- `mid` (Pole): the midpoint
- `pole` (Pole): the pole of inaccessibility
- `rings` (Rings): the shape's outlines
- **Returns** (Pole): the point

### `weightedPoint(rings, pole, weight)`

Weighted: a point part of the way from the medial axis point to the pole of inaccessibility, or the medial axis point where any of the line between them is unsuitable (see `pointAlongLine`).

- `rings` (Rings): the shape's outlines
- `pole` (Pole): the shape's pole of inaccessibility
- `weight` (number): how far along the line, in percent: 0 = the medial axis point, 100 = the pole
- **Returns** (Pole): the label point, with replaced = true if the line was unsuitable

### `pointAlongLine(start, pole, rings, weight)`

Finds a point part of the way along the straight line from a starting point to a shape's pole of inaccessibility, as long as every point of the line is inside the shape and far enough from its edges (see `pointTowardPole` for what far enough means).

- `start` (Pole): the starting point
- `pole` (Pole): the pole of inaccessibility
- `rings` (Rings): the shape's outlines
- `weight` (number): how far along the line, in percent: 0 = the start, 100 = the pole
- **Returns** (Pole or null): the point, or null if any part of the line is unsuitable

## Geographic midpoint algorithm

### `shapeMidpoint(rings)`

Finds a shape's geographic midpoint: the center of its area on the map, its balance point. Holes are left out, and only the largest polygon counts when prefer_largest_polygon is on.

- `rings` (Rings): the shape's outlines
- **Returns** (Pole or null): the midpoint, or null if the shape has no area. Its distance is negative if it lies outside the shape.

## Pole of inaccessibility algorithm

### `polylabel(rings, precision)`

Finds the pole of inaccessibility: the point inside a shape that is farthest from its edges. It covers the shape with square cells and keeps splitting the most promising one until no cell can beat the best point by more than the precision.

- `rings` (Rings): the shape's outlines, each an array of [x, y] points
- `precision` (number, optional): how close to the true optimum to get, in the rings' units (default 1)
- **Returns** (Pole): the label point

### `addCell(cx, cy, ch, near)`

*Helper inside `polylabel`.* Measures a cell and queues it, or drops it early when it cannot contain a better point.

- `cx` (number): cell center x
- `cy` (number): cell center y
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

- `x` (number): center x
- `y` (number): center y
- `h` (number): half the cell's size (0 for a single point)
- `rings` (Rings): the shape's outlines
- **Returns** (Cell): the cell

### `centroidCell(rings)`

Makes a cell at the centroid of the shape's largest ring, a good first guess for the search.

- `rings` (Rings): the shape's outlines
- **Returns** (Cell): the cell

### `MaxHeap()`

A priority queue of cells. The cell with the highest max always comes out first.

### `MaxHeap.prototype.size()`

Number of cells in the queue.

- **Returns** (number): the count

### `MaxHeap.prototype.push(item)`

Adds a cell to the queue.

- `item` (Cell): a cell with a max value

### `MaxHeap.prototype.pop()`

Removes the cell with the highest max.

- **Returns** (Cell): that cell

## Medial axis algorithm

### `medialPoint(rings, pole)`

Finds the middle of a shape's medial axis: the point halfway along its spine. If that is too close to the shape's edge (see `selective_min_clearance`), the nearest point along the spine that has enough room is used, or failing that the pole of inaccessibility. The widest point of the medial axis isn't used, because that is the pole of inaccessibility.

- `rings` (Rings): the shape's outlines
- `pole` (Pole): the shape's pole of inaccessibility
- **Returns** (Pole): the point, with replaced = true if it isn't the halfway point

### `medialHorizontalMidpoint(rings)`

Finds the horizontal midpoint of a shape's medial axis: the point on its spine midway between the spine's left and right ends. Where a winding spine passes that position more than once, the point with the most room around it is used. 

- `rings` (Rings): the shape's outlines
- **Returns** (Pole or null): the point, or null if the shape has no spine

### `medialSpine(rings)`

Finds the spine of a shape: the longest path along its medial axis. If the shape has several polygons, only the largest is used.

- `rings` (Rings): the shape's outlines
- **Returns** (Object[]): the points of the spine in order, as { x, y, at }, where at is the distance from its start; empty if there is none

### `measure(from)`

*Helper inside `medialSpine`.* Measures the distance along the axis from one point to every other.

- `from` (number): index of the starting point
- **Returns** (number): index of the farthest point; each point's from and at are set

### `outlineSamples(rings, count)`

Places points evenly along a polygon's outlines, each linked to its neighbors. Outlines are followed in the direction that keeps the inside of the polygon on the same side.

- `rings` (Rings): the polygon: its outline, then its holes
- `count` (number): about how many points to place in all
- **Returns** (Object[]): the points as { x, y, prev, next }, where prev and next are indexes

## Straight skeleton algorithm

### `skeletonPoint(rings, pole)`

Finds a shape's straight skeleton point: the peak of its straight skeleton. If that is too close to the shape's edge (see `selective_min_clearance`), the pole of inaccessibility is used.

- `rings` (Rings): the shape's outlines
- `pole` (Pole): the shape's pole of inaccessibility
- **Returns** (Pole): the point, with replaced = true if it is the pole instead

### `skeletonPeak(rings)`

Finds the peak of a shape's straight skeleton. The skeleton is traced by the corners of the outline as every side moves inward at the same speed; the peak is the last place left when the outline has shrunk to nothing. The outline is simplified first. If the shape has several polygons, only the largest is used.

- `rings` (Rings): the shape's outlines
- **Returns** (Object or null): the peak as { x, y, height }, where height is how far the sides had moved; null if it could not be found

### `drop(v)`

*Helper inside `skeletonPeak`.* Takes a corner out of its outline.

- `v` (Object): the corner

### `tidy()`

*Helper inside `skeletonPeak`.* Tidies every outline after a change: removes sides that have shrunk to nothing and outlines that have vanished, then works out how each corner moves.

### `simplifyRing(ring, tolerance)`

Simplifies an outline: leaves out points that are within a set distance of the line joining the points kept on either side (the Douglas-Peucker method).

- `ring` (Point[]): the outline
- `tolerance` (number): the distance
- **Returns** (Point[]): the simplified outline

## Constrained Delaunay triangulation algorithm

### `trianglePoint(rings, pole)`

Finds a shape's triangulation point: the center of the largest triangle in its constrained Delaunay triangulation. If that is too close to the shape's edge (see `selective_min_clearance`), the next largest with enough room is used, or failing that the pole of inaccessibility.

- `rings` (Rings): the shape's outlines
- `pole` (Pole): the shape's pole of inaccessibility
- **Returns** (Pole): the point, with replaced = true if it isn't in the largest triangle

### `shapeTriangles(rings)`

Divides a shape into triangles that use only its own corners and never cross its outline, and are otherwise as close to even-sided as possible (a constrained Delaunay triangulation). If the shape has several polygons, only the largest is used.

- `rings` (Rings): the shape's outlines
- **Returns** (Object[]): the triangles inside the shape as { x, y, area }: the center and area of each

### `turn(a, b, c)`

*Helper inside `shapeTriangles`.* Tells which side of a line a point is on.

- `a` (number): index of the line's first point
- `b` (number): index of its second point
- `c` (number): index of the point
- **Returns** (number): above 0 if c is on the inner side of a to b, below 0 if on the other

### `flip(a, b, c, d)`

*Helper inside `shapeTriangles`.* Swaps the shared side of two triangles for the other diagonal of the four-sided figure they make.

- `a` (number): index of one end of the shared side
- `b` (number): index of its other end
- `c` (number): index of the third point of the triangle on one side
- `d` (number): index of the third point of the triangle on the other side

## Common / Shared algorithm methods and functions

### `labelPole(rings, precision, method, weight)`

Finds a shape's label point with the chosen method, using only its largest polygon when prefer_largest_polygon is on. Each method has its own section above. The midpoint method uses the geographic midpoint as it is, even if it is outside the shape.

- `rings` (Rings): the shape's outlines
- `precision` (number): see polylabel
- `method` (string, optional): 'pole' (the default here), 'selective', 'hybrid', 'weighted', 'midpoint', 'medial', 'skeleton' or 'triangles'
- `weight` (number, optional): weighted only: how far along the line, 0 to 100 percent
- **Returns** (Pole): the label point, with replaced = true if the method's first choice was unsuitable, so another point was used

### `shapePole(shape, rings, precision, method, weight)`

Finds a shape's label point once and remembers it, so an automated batch doesn't search again.

- `shape` (Shape): the shape that keeps the result
- `rings` (Rings): the outlines to use
- `precision` (number): see polylabel
- `method` (string, optional): 'pole' (the default here), 'selective', 'hybrid', 'weighted', 'midpoint', 'medial', 'skeleton' or 'triangles'
- `weight` (number, optional): weighted only: how far along the line, 0 to 100 percent
- **Returns** (Pole): the label point

### `shapeRoom(shape, rings, precision)`

Finds how much room a shape has at its widest spot: the distance from its pole of inaccessibility to the nearest edge. Remembered like its label point.

- `shape` (Shape): the shape that keeps the result
- `rings` (Rings): the outlines to use
- `precision` (number): see polylabel
- **Returns** (number): the distance, in the rings' units

### `farEnough(point, pole)`

Tells whether a point is inside its shape and far enough from its edges to be a label point: at least `selective_min_clearance` times as far as the pole of inaccessibility is.

- `point` (Pole or null): the point, if there is one
- `pole` (Pole): the shape's pole of inaccessibility
- **Returns** (boolean): true if the point is suitable

### `labeledRings(rings)`

Gets the part of a shape that its label point is worked out from: the largest polygon when prefer_largest_polygon is on, otherwise the whole shape.

- `rings` (Rings): the shape's outlines
- **Returns** (Rings): the outlines to use

### `splitPolygons(rings)`

Splits a shape into separate polygons, each with its own holes.

- `rings` (Rings): the shape's outlines
- **Returns** (Object[]): the polygons as { rings, area }, largest first

### `ringsArea(rings)`

Adds up a shape's area, with holes subtracted.

- `rings` (Rings): the shape's outlines
- **Returns** (number): the area

### `ringContains(ring, x, y)`

Tests whether a point is inside a single ring.

- `ring` (Ring): an array of [x, y] points
- `x` (number): point x
- `y` (number): point y
- **Returns** (boolean): true if inside

### `insideRings(x, y, rings)`

Tests whether a point is inside a shape, allowing for holes.

- `x` (number): point x
- `y` (number): point y
- `rings` (Rings): the shape's outlines
- **Returns** (boolean): true if inside

### `orientRing(ring, hole)`

Turns an outline, if needed, so that the inside of its polygon is always on the same side.

- `ring` (Point[]): the outline
- `hole` (boolean): true if it is a hole
- **Returns** (Point[]): the outline, or a reversed copy

### `pointToPolygonDist(x, y, rings)`

Signed distance from a point to a shape's nearest edge: positive inside, negative outside.

- `x` (number): point x
- `y` (number): point y
- `rings` (Rings): the shape's outlines
- **Returns** (number): signed distance

### `segDistSq(px, py, a, b)`

Squared distance from a point to a line segment.

- `px` (number): point x
- `py` (number): point y
- `a` (Point): segment start [x, y]
- `b` (Point): segment end [x, y]
- **Returns** (number): squared distance

### `delaunayTriangles(pts)`

Joins points into triangles whose surrounding circles hold no other point (a Delaunay triangulation), adding the points from left to right.

- `pts` (Object[]): the points, each with x and y
- **Returns** (Object[]): the triangles as { v, x, y, r2 }: the indexes of the three points, and the circle through them (its center and squared radius)

### `triangle(a, b, c)`

*Helper inside `delaunayTriangles`.* Makes a triangle and works out the circle through its corners.

- `a` (number): index of the first point
- `b` (number): index of the second point
- `c` (number): index of the third point
- **Returns** (Object or null): the triangle, or null if the points are in a line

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
- **Returns** (Shape[]): one shape per path

### `geoidChoices(svgText, attrName, idAttrName, stateAttrName)`

Builds the setup screen's district list: the state's entry first, then every distinct GEOID in numeric order.

- `svgText` (string): the SVG file's text
- `attrName` (string): attribute holding the label text
- `idAttrName` (string): attribute holding the GEOID
- `stateAttrName` (string): attribute holding the state's FIPS code
- **Returns** (Choice[]): the list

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

- `m1` (Matrix): outer matrix [a, b, c, d, e, f]
- `m2` (Matrix): inner matrix
- **Returns** (Matrix): the combined matrix

### `parseTransform(s)`

Converts an SVG transform attribute (matrix, translate, scale, rotate, skewX, skewY, in any combination) to one matrix.

- `s` (string or null): the attribute's value
- **Returns** (Matrix or null): the matrix, or null if there is no transform

### `parsePathD(d)`

Converts path data to rings of points. Curves are reduced to their end points.

- `d` (string): the path's "d" attribute
- **Returns** (Rings): the rings, each with at least three points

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
- **Returns** (Array.<(string or number)>): command letters as strings, numbers as numbers

### `splitShapes(shapes, rangeSuffix)`

Separates the map's paths from the hidden full set of districts, using the group whose id ends with the range suffix. Without such a group, every path is the map.

- `shapes` (Shape[]): from readSvgPaths
- `rangeSuffix` (string): ending of the map group's id
- **Returns** (SplitShapes): the two sets of paths

### `findSelected(split, geoid)`

Finds the selected district on the map or, failing that, in the hidden group together with the range that contains it.

- `split` (SplitShapes): from splitShapes
- `geoid` (string): the selected GEOID
- **Returns** (SelectedInfo or null): the district, or null if it isn't in the file

### `matchShape(gb, shapeBounds, tol)`

Finds the SVG shape that a document path came from, by comparing bounds.

- `gb` (Bounds): the path's bounds [left, top, right, bottom]
- `shapeBounds` (Bounds[]): every shape's bounds in document points
- `tol` (number): largest difference allowed on any side
- **Returns** (number): the shape's index, or -1

## Label text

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

### `label1From(value, re, trim)`

Makes label 1, the selected district's text, in two parts so it can wrap.

- `value` (string or null): the path's name attribute
- `re` (RegExp): the label 1 regex
- `trim` (boolean): remove leading zeros from the second part
- **Returns** (Object or null): { first, second }, or null if nothing matched

### `rangeLabel(value, exclude)`

Makes a range's label: its whole value, optionally with one district number taken out.

- `value` (string or null): the path's name attribute
- `exclude` (number or null, optional): district number to leave out, or null
- **Returns** (string or null): the label, or null if nothing is left

### `parseRange(s)`

Expands range text such as "28-39, 41-47" to its district numbers, sorted and without duplicates.

- `s` (string): the range text
- **Returns** (number[] or null): the numbers, or null if the text isn't a list of numbers and ranges

### `formatRange(nums)`

Turns sorted numbers back into range text such as "28-39, 41, 43-47".

- `nums` (number[]): sorted district numbers
- **Returns** (string): the range text

### `rangeLines(text, k)`

Splits a range label at its commas into lines of balanced length.

- `text` (string): the range label
- `k` (number): how many lines to make
- **Returns** (string[] or null): the lines, or null if the label has too few parts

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

## Label placement: overlaps and leader lines

### `placementRings(shape, copied, copiedPoint)`

Gives the outlines to place a shape's label in once a district has been copied on top of it. The copied district counts as a hole. Used only when range_selected_as_dot is false.

- `shape` (Shape): the shape to label
- `copied` (Shape or null): the copied district's shape
- `copiedPoint` (Pole or null): a point inside the copied district
- **Returns** (Rings): the outlines

### `rectFits(cx, cy, halfW, halfH, rings)`

Tests whether a box lies wholly inside a shape.

- `cx` (number): box center x
- `cy` (number): box center y
- `halfW` (number): half the box's width
- `halfH` (number): half its height
- `rings` (Rings): the shape's outlines
- **Returns** (boolean): true if it fits

### `nearestOnRects(px, py, rects)`

Finds the point on any of the text's line boxes that is nearest to a point.

- `px` (number): point x
- `py` (number): point y
- `rects` (TextRect[]): one { x0, y0, x1, y1 } per line of text
- **Returns** (Point or null): the point, or null without boxes

### `crossesBoxes(seg, boxes, own)`

Tests whether a line crosses any label except its own.

- `seg` (Segment): the line
- `boxes` (Box[]): every label's box
- `own` (number): index of the line's own label
- **Returns** (boolean): true if it does

### `arrowHead(seg, length)`

Works out the arrowhead for the end of a line, and where the line has to stop to meet it.

- `seg` (Segment): the line, [x1, y1, x2, y2], ending at the arrow's tip
- `length` (number): the arrowhead's length
- **Returns** (Object): { line, points }: the shortened line, and the arrowhead's three corners

### `gapLeader(seg, g)`

Shortens a leader at its text end to leave a small gap.

- `seg` (Segment): [x1, y1, x2, y2], text end first
- `g` (number): the gap's length
- **Returns** (Segment): the shortened leader

### `labelBoxes(items, spots)`

Lists the final box of each placed label, at its chosen wrapping and size.

- `items` (LabelItem[]): the labels (see resolveLabels)
- `spots` (Placement[]): their positions, from resolveLabels
- **Returns** (Box[]): the boxes, in the same order

### `segHitsLabels(seg, boxes, self)`

Tests whether a line crosses any label box except one.

- `seg` (Segment): [x1, y1, x2, y2]
- `boxes` (Box[]): from labelBoxes
- `self` (number): index of the box to ignore
- **Returns** (boolean): true if it crosses one

### `textLeaderStart(px, py, rects, boxes, self)`

Chooses where on the text a leader starts: as near as possible to its end point, without crossing another label or the label's own other lines.

- `px` (number): the leader's end x
- `py` (number): the leader's end y
- `rects` (TextRect[]): one box per line of text
- `boxes` (Box[]): every label's box
- `self` (number): index of this label's box
- **Returns** (Point or null): the point, or null if every start crosses a label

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

### `rectTouchesRings(cx, cy, hw, hh, rings)`

Tests whether a box crosses any edge of a shape. No code calls it at present.

- `cx` (number): box center x
- `cy` (number): box center y
- `hw` (number): half the box's width
- `hh` (number): half its height
- `rings` (Rings): the shape's outlines
- **Returns** (boolean): true if it does

### `resolveLabels(items, o)`

Places every label so that none overlap. It runs several passes in different orders and keeps the one with the fewest crossing leaders, then the fewest labels off their district, then the least movement. If keeping labels out of the margin leaves one with no clear spot, they are placed again without that limit.

- `items` (LabelItem[]): the labels to place
- `o` (PlacementOptions): the options
- **Returns** (Placement[]): one position per label, in the same order

### `shrinkSteps(max)`

Lists the sizes a label may take, from full size down to the smallest allowed.

- `max` (number): most a label may shrink (0.07 = 7%)
- **Returns** (number[]): scale factors, largest first

### `resolveLabelsOnce(items, o, order)`

Does one placement pass: places each label in the given order, then tries to remove leaders and unwrap labels.

- `items` (LabelItem[]): the labels
- `o` (PlacementOptions): the options
- `order` (number[]): label indexes in the order to place them
- **Returns** (Placement[]): one position per label

### `inBounds(cx, cy, hw, hh)`

*Helper inside `resolveLabelsOnce`.* Tests whether a box is inside the area for labels (o.bounds), if there is one.

- `cx` (number): box center x
- `cy` (number): box center y
- `hw` (number): half its width
- `hh` (number): half its height
- **Returns** (boolean): true if it is

### `clear(cx, cy, hw, hh)`

*Helper inside `resolveLabelsOnce`.* Tests whether a box is inside the area for labels and clear of every placed label, obstacle and leader.

- `cx` (number): box center x
- `cy` (number): box center y
- `hw` (number): half its width
- `hh` (number): half its height
- **Returns** (boolean): true if clear

### `leaderCrossesLabels(seg)`

*Helper inside `resolveLabelsOnce`.* Tests whether a leader crosses any label placed so far.

- `seg` (Segment): [x1, y1, x2, y2]
- **Returns** (boolean): true if it does

### `leaderFor(cx, cy, hw, hh, px, py)`

*Helper inside `resolveLabelsOnce`.* Draws a straight leader from the edge of a label's box to a point.

- `cx` (number): box center x
- `cy` (number): box center y
- `hw` (number): half its width
- `hh` (number): half its height
- `px` (number): end x
- `py` (number): end y
- **Returns** (Segment or null): the leader, or null if the box covers the point

### `freePoints(it, bx0, by0, bx1, by1)`

*Helper inside `resolveLabelsOnce`.* Lists points of a district where a leader may end, nearest its label point first.

- `it` (LabelItem): the label
- `bx0` (number): left of the district's bounds
- `by0` (number): lower y of the bounds
- `bx1` (number): right of the bounds
- `by1` (number): upper y of the bounds
- **Returns** (Array.<number[]>): up to 60 points as [x, y, squared distance]

### `covered(px, py)`

*Helper inside `freePoints`.* Tests whether a placed label covers a point.

- `px` (number): point x
- `py` (number): point y
- **Returns** (boolean): true if covered

### `cleanLeader(cx, cy, hw, hh, free)`

*Helper inside `resolveLabelsOnce`.* Finds the shortest leader to a district that crosses no label.

- `cx` (number): box center x
- `cy` (number): box center y
- `hw` (number): half its width
- `hh` (number): half its height
- `free` (Point[]): possible end points, from freePoints
- **Returns** (Segment or null): the leader, or null if there is none

### `fallbackOutside(c, it, hw, hh, free)`

*Helper inside `resolveLabelsOnce`.* Makes the last-resort position: a clear spot whose leader crosses another label.

- `c` (Point): the spot [x, y]
- `it` (LabelItem): the label
- `hw` (number): half its width
- `hh` (number): half its height
- `free` (Point[]): possible end points
- **Returns** (Placement): a position marked as crossing

### `longEnough(sg, cx, cy, hw, hh)`

*Helper inside `resolveLabelsOnce`.* Tests whether a leader would be long enough to read as a line.

- `sg` (Segment): the leader
- `cx` (number): box center x
- `cy` (number): box center y
- `hw` (number): half its width
- `hh` (number): half its height
- **Returns** (boolean): true if it is

### `segHitsBoxes(sg, boxes)`

*Helper inside `resolveLabelsOnce`.* Tests whether a leader crosses any reserved spot. A spot that contains the leader's own end is ignored, because it can't be avoided.

- `sg` (Segment): the leader
- `boxes` (Box[]): reserved spots { x, y, hw, hh }
- **Returns** (boolean): true if it does

### `clearOf(cx, cy, hw, hh, boxes)`

*Helper inside `resolveLabelsOnce`.* Tests whether a box keeps the required gap from a list of boxes.

- `cx` (number): box center x
- `cy` (number): box center y
- `hw` (number): half its width
- `hh` (number): half its height
- `boxes` (Box[]): boxes { x, y, hw, hh }
- **Returns** (boolean): true if clear

### `overMap(cx, cy, hw, hh, edgesOnly)`

*Helper inside `resolveLabelsOnce`.* Tests whether a box covers any drawn district, to find blank areas for a callout label.

- `cx` (number): box center x
- `cy` (number): box center y
- `hw` (number): half its width
- `hh` (number): half its height
- `edgesOnly` (boolean, optional): true to look only for borders the box crosses
- **Returns** (boolean): true if it does

### `copyPlacement(res)`

*Helper inside `resolveLabelsOnce`.* Copies a position, so that later changes to one copy don't affect the other.

- `res` (Placement): the position
- **Returns** (Placement): the copy

### `slideToGap(res, hw, hh)`

*Helper inside `resolveLabelsOnce`.* Slides the selected label, once it needs a leader, to the spot where the leader runs best through the gaps between the other labels. It weighs the leader's length, how closely the leader passes other labels (o.leaderRoom), and how much of the label covers districts.

- `res` (Placement): the position found so far, with its leader
- `hw` (number): half the label's width
- `hh` (number): half its height
- **Returns** (Placement or null): the best position, or null if no spot is suitable

### `boxDistance(px, py, p, w, h)`

*Helper inside `slideToGap`.* Measures how far a point, or a box centered on it, is from a label.

- `px` (number): point x
- `py` (number): point y
- `p` (Box): the label's box
- `w` (number, optional): half the width of the box centered on the point
- `h` (number, optional): half its height
- **Returns** (number): the distance, 0 if they touch

### `crowding(sx, sy)`

*Helper inside `slideToGap`.* Adds up how closely a line passes the other labels.

- `sx` (number): start x
- `sy` (number): start y
- **Returns** (number): the cost, 0 if it keeps o.leaderRoom from every label

### `rate(cx, cy)`

*Helper inside `slideToGap`.* Rates a spot, with the leader starting at each of several points along the label's edge nearest the district, and keeps the best.

- `cx` (number): box center x
- `cy` (number): box center y

### `blankShare(cx, cy, hw, hh)`

*Helper inside `resolveLabelsOnce`.* Works out how much of a box is off the map.

- `cx` (number): box center x
- `cy` (number): box center y
- `hw` (number): half its width
- `hh` (number): half its height
- **Returns** (number): the share, 0 to 1, from 21 points spread over the box

### `placeBeside(it)`

*Helper inside `resolveLabelsOnce`.* Places a callout right beside its dot, with no leader line. It prefers a spot off the map, then one to the left or right of the dot, then the closest. It never covers another label's starting point.

- `it` (LabelItem): the selected label
- **Returns** (Object or null): { res: Placement, hw, hh }, or null if there is no room

### `lineToRange(it, cx, cy, hw, hh)`

*Helper inside `resolveLabelsOnce`.* Draws the line from a range's label to the range. It heads for the range's label point but stops a short way inside the range.

- `it` (LabelItem): the range label
- `cx` (number): box center x
- `cy` (number): box center y
- `hw` (number): half its width
- `hh` (number): half its height
- **Returns** (Segment or null): the line, or null if the box covers the label point

### `placeAway(it, limit)`

*Helper inside `resolveLabelsOnce`.* Places a range's label outside the range: at the nearest clear spot that crosses no border, off the map or within one other district. A spot that crosses a border is used only if no other turns up within 2.5 times its distance.

- `it` (LabelItem): the range label
- `limit` (number, optional): how far to look; the whole map if left out
- **Returns** (Object or null): { res: Placement, hw, hh, far }, or null if there is no such spot; far is the distance from the range's label point, times 2.5 if the spot crosses a border

### `placeAwayMoving(it)`

*Helper inside `resolveLabelsOnce`.* Places a range's label outside the range, moving one other label within its own district if that brings the range's label a good deal closer (to 70% of the distance or less).

- `it` (LabelItem): the range label
- **Returns** (Object or null): { res: Placement, hw, hh }, or null if there is no spot

### `placeOne(it, hw0, hh0)`

*Helper inside `resolveLabelsOnce`.* Finds the best spot for one label: its own point, then inside its district, then partly inside, then outside with a leader. It also picks the largest size that works there.

- `it` (LabelItem): the label
- `hw0` (number): half its full width
- `hh0` (number): half its full height
- **Returns** (Object): { res: Placement, hw, hh }, where hw and hh are the half sizes used

### `chooseWraps()`

*Helper inside `resolveLabelsOnce`.* Unwraps labels after placement. A label on several lines goes back to the version with the fewest lines that stays clear of every label and leader at its spot and is placed at least as well: a label that fitted its district still fits, the selected label still avoids the others, and a leader stays clean.

### `clearExcept(x, cx, cy, hw, hh)`

*Helper inside `resolveLabelsOnce`.* Tests whether a box is clear of every label and leader except one label's own.

- `x` (number): index of the label to ignore
- `cx` (number): box center x
- `cy` (number): box center y
- `hw` (number): half its width
- `hh` (number): half its height
- **Returns** (boolean): true if clear

### `leaderCrossesOthers(seg, x)`

*Helper inside `resolveLabelsOnce`.* Tests whether a leader crosses any label except its own.

- `seg` (Segment): the leader
- `x` (number): index of its label
- **Returns** (boolean): true if it does

### `repairLeaders()`

*Helper inside `resolveLabelsOnce`.* Tries to bring labels with leaders back onto their own district by moving neighbors within theirs.

### `lift(idxs)`

*Helper inside `resolveLabelsOnce`.* Takes labels and their leaders off the map while a repair is tried.

- `idxs` (number[]): indexes of the labels

### `put(idx, res)`

*Helper inside `resolveLabelsOnce`.* Puts a label on the map at a position and records it.

- `idx` (number): the label's index
- `res` (Placement): its position

### `bbox(it)`

*Helper inside `resolveLabelsOnce`.* Gets the bounds of a label's district, worked out once.

- `it` (LabelItem): the label
- **Returns** (number[]): [min x, min y, max x, max y]

### `pathSpots(it)`

*Helper inside `resolveLabelsOnce`.* Lists spots inside a label's district, nearest its point first, preferring sideways moves. Worked out once.

- `it` (LabelItem): the label
- **Returns** (Array.<number[]>): up to 150 spots as [x, y, weighted squared distance]

### `onPathRes(it, cx, cy)`

*Helper inside `resolveLabelsOnce`.* Describes a spot on a label's own district: on its point, wholly inside, or partly inside.

- `it` (LabelItem): the label
- `cx` (number): spot x
- `cy` (number): spot y
- **Returns** (Placement): a position without a leader

### `clearOfLeaders(cx, cy, hw, hh)`

*Helper inside `resolveLabelsOnce`.* Tests whether a box is clear of every leader.

- `cx` (number): box center x
- `cy` (number): box center y
- `hw` (number): half its width
- `hh` (number): half its height
- **Returns** (boolean): true if clear

### `clearPathSpot(idx)`

*Helper inside `resolveLabelsOnce`.* Finds the nearest clear spot on a label's own district.

- `idx` (number): the label's index
- **Returns** (Placement or null): a position, or null if there is none

### `tryRepair(x)`

*Helper inside `resolveLabelsOnce`.* Tries to move one label back onto its district, shifting up to three neighbors. Everything is put back if any of them can't be placed.

- `x` (number): the label's index
- **Returns** (boolean): true if it worked

### `placeWithoutLeaders(items, o)`

Places labels without leader lines, for small maps (MyCD). The selected label is always shown. Every other label must sit on its own district, or it is hidden.

- The selected label goes inside its district if it fits there. If it covers no more than half of a district it doesn't fit, it stays on its label point. Otherwise it goes right beside the district, or beside the dot that marks it, in a blank area if one is near.
- The others are placed from the largest district to the smallest, so where labels compete for space, the smallest districts lose theirs first. A label needs a spot where at least o.minOnDistrict of it is on its own district, clear of other labels and of the selected district. A range label with no such spot may use one with o.minOnRange of it on the range.
- A label left out gets a second chance: up to three neighbors may shift within their own districts to make room for it. If that fails, it and those neighbors may also be smaller: first halfway to their smallest size (minScale), then at it.

- `items` (LabelItem[]): the labels to place
- `o` (PlacementOptions): the options
- **Returns** (Placement[]): one position per label, in the same order; where is 'hidden' for a label to leave out, and 'beside' for a selected label next to its district

### `put(idx, s)`

*Helper inside `placeWithoutLeaders`.* Records a label's position.

- `idx` (number): the label's index
- `s` (Object): its spot, from findSpot or placeSelected

### `within(cx, cy, hw, hh)`

*Helper inside `placeWithoutLeaders`.* Tests whether a box is inside the area for labels.

- `cx` (number): box center x
- `cy` (number): box center y
- `hw` (number): half its width
- `hh` (number): half its height
- **Returns** (boolean): true if it is

### `overlapping(cx, cy, hw, hh, boxes)`

*Helper inside `placeWithoutLeaders`.* Lists the labels and obstacles that a box would overlap.

- `cx` (number): box center x
- `cy` (number): box center y
- `hw` (number): half its width
- `hh` (number): half its height
- `boxes` (Box[]): the boxes to test
- **Returns** (Box[]): the ones it overlaps

### `enoughOn(cx, cy, hw, hh, rings, least)`

*Helper inside `placeWithoutLeaders`.* Tests whether enough of a box is on a district.

- `cx` (number): box center x
- `cy` (number): box center y
- `hw` (number): half its width
- `hh` (number): half its height
- `rings` (Rings): the district's outlines
- `least` (number): the share needed, 0 to 1
- **Returns** (boolean): true if at least that share is

### `versions(it)`

*Helper inside `placeWithoutLeaders`.* Gets the versions a label may use at the current level: largest text first, then fewest lines. The selected label stays at full size.

- `it` (LabelItem): the label
- **Returns** (Object[]): its versions: { w, h, alt, scale }

### `districtSpots(it)`

*Helper inside `placeWithoutLeaders`.* Lists spots on a label's district, nearest its label point first, preferring sideways moves. Worked out once.

- `it` (LabelItem): the label
- **Returns** (Array.<number[]>): spots as [x, y, weighted squared distance]

### `allowed(it, cx, cy, hw, hh)`

*Helper inside `placeWithoutLeaders`.* Tests whether a label may sit at a spot, apart from the other labels: inside the area for labels, enough of it on its own district, and clear of the dot and the selected district.

- `it` (LabelItem): the label
- `cx` (number): spot x
- `cy` (number): spot y
- `hw` (number): half the label's width
- `hh` (number): half its height
- **Returns** (boolean): true if it may

### `spotAt(it, s)`

*Helper inside `placeWithoutLeaders`.* Gets one of a label's spots. The first is its label point, so the full list is only worked out for labels that have to move.

- `it` (LabelItem): the label
- `s` (number): the spot's index
- **Returns** (number[] or undefined): [x, y, ...], or undefined past the last spot

### `known(it, v, s)`

*Helper inside `placeWithoutLeaders`.* Remembers what is known about one of a label's spots, because the same spots are tried many times while neighbors are moved.

- `it` (LabelItem): the label
- `v` (number): the version's index
- `s` (number): the spot's index in districtSpots
- **Returns** (Object): { ok: may the label sit here, fits: is it wholly on its district }; fits is filled in by fitsAt

### `fitsAt(it, v, s)`

*Helper inside `placeWithoutLeaders`.* Tests whether a label fits wholly on its district at one of its spots.

- `it` (LabelItem): the label
- `v` (number): the version's index
- `s` (number): the spot's index in districtSpots
- **Returns** (boolean): true if it fits

### `findSpot(it, boxes)`

*Helper inside `placeWithoutLeaders`.* Finds a label's best spot on its own district: its label point, then the nearest spot where it fits, then the nearest where enough of it is on the district.

- `it` (LabelItem): the label
- `boxes` (Box[]): the labels to keep clear of
- **Returns** (Object or null): { x, y, hw, hh, where, alt }, or null if there is none

### `makeRoom(idx)`

*Helper inside `placeWithoutLeaders`.* Tries to show a hidden label by moving up to three neighbors within their own districts.

- `idx` (number): the hidden label's index
- **Returns** (boolean): true if it worked

### `placeSelected(it)`

*Helper inside `placeWithoutLeaders`.* Finds the selected label's spot. It is always given one.

- `it` (LabelItem): the selected label
- **Returns** (Object): { x, y, hw, hh, where, alt }

### `made(x, y, n, where)`

*Helper inside `placeSelected`.* Makes a spot from a position and a version.

- `x` (number): center x
- `y` (number): center y
- `n` (number): the version's index
- `where` (string): what kind of spot it is
- **Returns** (Object): { x, y, hw, hh, where, alt }

### `overDistricts(cx, cy, hw, hh, but)`

*Helper inside `placeWithoutLeaders`.* Tests whether a box covers part of any drawn district except one.

- `cx` (number): box center x
- `cy` (number): box center y
- `hw` (number): half its width
- `hh` (number): half its height
- `but` (LabelItem): the label whose district doesn't count
- **Returns** (boolean): true if it does

## Building the exported SVG

### `parentKey(shape)`

Makes the name that ties a path to its label and leader, such as "geoid-0646" or "range-28-39-41-47".

- `shape` (Shape): an SVG shape
- **Returns** (string): the key

### `escapeXml(s)`

Escapes the characters that have a meaning in XML.

- `s` (string): any text
- **Returns** (string): text that is safe in an element or attribute

### `fmt(v)`

Formats a number for the SVG, with at most two decimals.

- `v` (number): the number
- **Returns** (string): the text

### `marginFrame(box, boxes, margin)`

Finds the area an exported file shows: everything drawn, plus the same blank margin on every side. Labels can sit outside the map, so they count too.

- `box` (Object): the map's bounds: { minX, minY, maxX, maxY }
- `boxes` (Box[]): the boxes of everything else drawn, in the same units
- `margin` (number): the margin's width, as a share of the drawing's longer side
- **Returns** (Object): the area: { minX, minY, maxX, maxY }

### `expandToShape(f, size)`

Widens or heightens an area around its center until it has a given shape.

- `f` (Object): the area: { minX, minY, maxX, maxY }
- `size` (Object): the shape wanted: { width, height }, in any unit
- **Returns** (Object): the area, as large as before or larger

### `labelArea(box, margin, canvas)`

Works out where labels may go: inside the map's outer edges or, when the canvas is expanded (MyCD), anywhere on it outside its margin.

- `box` (Object): the map's bounds: { minX, minY, maxX, maxY }
- `margin` (number): the blank margin, as a share of the map's longer side
- `canvas` (Object or null): the canvas's shape { width, height }, or null if not expanded
- **Returns** (Object): the area for labels: { minX, minY, maxX, maxY }

### `exportFrame(box, boxes, margin, canvas)`

Works out the area an exported file shows: everything drawn plus the blank margin and, when the canvas is expanded (MyCD), extra empty space that gives it the canvas's shape.

- `box` (Object): the map's bounds: { minX, minY, maxX, maxY }
- `boxes` (Box[]): everything else drawn
- `margin` (number): the blank margin, as a share of the drawing's longer side
- `canvas` (Object or null): the canvas's shape { width, height }, or null if not expanded
- **Returns** (Object): the area: { minX, minY, maxX, maxY }

### `buildClassedSvg(o)`

Builds the whole exported SVG: districts, leader lines, marker, labels and optional pole dots, styled only through classes. Its size is in points, the same as the map in Illustrator, with y running down.

- `o` (ExportData): the drawing's contents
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

## Inside a run

### `say(msg)`

Reports a problem that ends the run.

- `msg` (string): the message
- **Throws** (Object): { polylabelAbort, message } in an automated run, instead of showing an alert
- **Illustrator:** [`alert()`](https://extendscript.docsforadobe.dev/extendscript-tools-features/user-notification-dialogs/#alert)

### `toAI(x, y)`

Converts an SVG point to a point in the document.

- `x` (number): x in SVG units
- `y` (number): y in SVG units
- **Returns** (Point): the point, in points

### `pointMethodText(id)`

Gets a label point method's name, for the summary.

- `id` (string): the method's id in `LABEL_POINT_METHODS`
- **Returns** (string): its name in the setup screen

### `isSelected(shape)`

Tests whether a shape is the selected district.

- `shape` (Shape): an SVG shape
- **Returns** (boolean): true if it is

### `ringsAfterCopy(shape)`

Gives a shape's outlines as they are on the finished map, with a copied district cut out.

- `shape` (Shape): an SVG shape
- **Returns** (Rings): the outlines

## PNG check, text and timing

### `pngInfo(f)`

Checks that a file is a complete PNG and reads its size.

- `f` (File): the file
- **Returns** (Object): { ok, width, height }, or { ok: false, problem }
- **Illustrator:** [`File.open(), read(), write(), seek(), close()`](https://extendscript.docsforadobe.dev/file-system-access/file-object/#fileopen)

### `u32(s, o)`

*Helper inside `pngInfo`.* Reads a four-byte whole number from binary text.

- `s` (string): the text
- `o` (number): position of its first byte
- **Returns** (number): the value

### `redraw()`

Makes Illustrator lay out pending text and redraw, and counts it for the timing summary.

- **Illustrator:** [`app.redraw()`](https://ai-scripting.docsforadobe.dev/jsobjref/Application/#applicationredraw)

### `newLabelFrame(layer, text, size, color, font)`

Creates a centered text label on a layer.

- `layer` (Layer): where to put it
- `text` (string): the label, with lines separated by \r
- `size` (number): font size in points
- `color` (RGBColor): text color
- `font` (TextFont or null): the font, or null for the default
- **Returns** (TextFrame): the new label
- **Illustrator:** [`TextFrameItems.add()`](https://ai-scripting.docsforadobe.dev/jsobjref/TextFrameItems/#textframeitemsadd)

### `setFrameText(tf, text, size, color, font)`

Sets a label's text, font, size, color and centering.

- `tf` (TextFrame): the label
- `text` (string): its text, with lines separated by \r
- `size` (number): font size in points
- `color` (RGBColor): text color
- `font` (TextFont or null): the font, or null to leave it
- **Illustrator:** [`TextFrameItem.contents`](https://ai-scripting.docsforadobe.dev/jsobjref/TextFrameItem/#textframeitemcontents), [`TextRange.characterAttributes`](https://ai-scripting.docsforadobe.dev/jsobjref/TextRange/#textrangecharacterattributes), [`TextRange.paragraphAttributes`](https://ai-scripting.docsforadobe.dev/jsobjref/TextRange/#textrangeparagraphattributes), [`Justification`](https://ai-scripting.docsforadobe.dev/jsobjref/scripting-constants/#justification)

### `sizeFits(sz, lrec)`

Tests whether a label of a given size fits inside its shape at its label point.

- `sz` (Size): { w, h } in SVG units
- `lrec` (LabelRecord): the label's record, with pole and rings
- **Returns** (boolean): true if it fits

### `sizeDiag(sz)`

Length of a box's diagonal, used to pick the most compact wrapping.

- `sz` (Size): { w, h }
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

Finds the bold font for label 1, once per run: the bold style of the document's text font, then Myriad Pro Bold, then Arial Bold. For italics it looks for the bold italic styles first, and falls back to these.

- **Returns** (TextFont or null): the font, or null for the regular one
- **Illustrator:** [`TextFrameItems.add()`](https://ai-scripting.docsforadobe.dev/jsobjref/TextFrameItems/#textframeitemsadd), [`TextFrameItem.contents`](https://ai-scripting.docsforadobe.dev/jsobjref/TextFrameItem/#textframeitemcontents), [`TextRange.characterAttributes`](https://ai-scripting.docsforadobe.dev/jsobjref/TextRange/#textrangecharacterattributes), [`PathItem.remove()`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitemremove), [`app.textFonts, getByName()`](https://ai-scripting.docsforadobe.dev/jsobjref/TextFonts/#textfontsgetbyname)

## Working with the document's art

### `allContainers()`

Lists every group and layer except the script's own.

- **Returns** (Array.<(GroupItem or Layer)>): groups first, then layers
- **Illustrator:** [`Document.groupItems`](https://ai-scripting.docsforadobe.dev/jsobjref/Document/#documentgroupitems)

### `addLayers(layers)`

*Helper inside `allContainers`.* Adds each layer and its sublayers to the list, skipping the script's own.

- `layers` (Layers): the layers to go through
- **Illustrator:** [`Document.layers`](https://ai-scripting.docsforadobe.dev/jsobjref/Document/#documentlayers)

### `normName(n)`

Simplifies a name for comparison: undoes Illustrator's escaping and ignores case.

- `n` (string): a layer or group name
- **Returns** (string): the simplified name

### `shapeCount(c)`

Counts the map shapes in a group or layer.

- `c` (GroupItem or Layer): the container
- **Returns** (number): the count
- **Illustrator:** [`PageItem.typename`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemtypename)

### `walk(items)`

*Helper inside `shapeCount`.* Counts the shapes among some items, looking inside groups.

- `items` (PageItems): the items
- **Illustrator:** [`PageItem.typename`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemtypename), [`Layer.pageItems, GroupItem.pageItems`](https://ai-scripting.docsforadobe.dev/jsobjref/Layer/#layerpageitems), [`PathItem.closed, clipping, guides`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitemclosed)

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
- **Illustrator:** [`PageItem.typename`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemtypename), [`PageItem.parent`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemparent)

### `setContainerHidden(c, hide)`

Hides or shows a group or layer.

- `c` (GroupItem or Layer): the container
- `hide` (boolean): true to hide it
- **Illustrator:** [`Layer.visible, Layer.locked`](https://ai-scripting.docsforadobe.dev/jsobjref/Layer/#layervisible), [`PageItem.typename`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemtypename), [`PageItem.hidden`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemhidden)

### `containerNames()`

Lists up to 12 groups and layers, for the "could not find the map group" message.

- **Returns** (string): one line each, with shape counts
- **Illustrator:** [`PageItem.typename`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemtypename)

### `findNamed(group, prefix, out)`

Collects the items in a group whose names start with some text.

- `group` (GroupItem or Layer): where to look
- `prefix` (string): the text
- `out` (PageItem[]): receives the items
- **Illustrator:** [`Layer.pageItems, GroupItem.pageItems`](https://ai-scripting.docsforadobe.dev/jsobjref/Layer/#layerpageitems), [`PageItem.typename`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemtypename)

### `indexIn(list, item)`

Finds an item's position in a list.

- `list` (Array): the list
- `item` (Object): the item
- **Returns** (number): its index, or -1

### `fromAI(x, y)`

Converts a document point to an SVG point.

- `x` (number): x in points
- `y` (number): y in points
- **Returns** (Point): the point, in SVG units

### `boxFromAI(r)`

Converts bounds from Illustrator into a box in SVG units.

- `r` (number[]): the bounds in points: [left, top, right, bottom]
- **Returns** (Box): the box

### `asBox(f)`

Converts an area to a box given by its center and half sizes.

- `f` (Object): the area: { minX, minY, maxX, maxY }
- **Returns** (Box): the box: { x, y, hw, hh }

### `areaRect(f)`

Converts an area from SVG units to Illustrator's form.

- `f` (Object): the area: { minX, minY, maxX, maxY }
- **Returns** (number[]): the area in points: [left, top, right, bottom]

### `scaleToFit(r)`

Works out the PNG scale that fits an area inside the chosen maximum width and height (see `pngFitScale`).

- `r` (number[]): the area in points: [left, top, right, bottom]
- **Returns** (number): the scale in percent

### `activeBoard()`

Finds the artboard that Illustrator exports.

- **Returns** (Artboard): the active artboard
- **Illustrator:** [`Document.artboards`](https://ai-scripting.docsforadobe.dev/jsobjref/Document/#documentartboards), [`getActiveArtboardIndex()`](https://ai-scripting.docsforadobe.dev/jsobjref/Artboards/#artboardsgetactiveartboardindex)

### `exportPng(file, options, rect)`

Exports the document as a PNG. Given an area, resizes the active artboard to it for the export only, and always puts the artboard back.

- `file` (File): the file to write
- `options` (ExportOptionsPNG24): the PNG's settings
- `rect` (number[], optional): the area in points: [left, top, right, bottom]
- **Throws** (Error): if Illustrator can't resize the artboard or export the file
- **Illustrator:** [`Artboard.artboardRect`](https://ai-scripting.docsforadobe.dev/jsobjref/Artboard/#artboardartboardrect), [`Document.exportFile()`](https://ai-scripting.docsforadobe.dev/jsobjref/Document/#documentexportfile), [`ExportType`](https://ai-scripting.docsforadobe.dev/jsobjref/scripting-constants/#exporttype)

### `textLineRects(tf)`

Measures the letters actually drawn, one box per line of text, using a temporary outlined copy.

- `tf` (TextFrame): the label
- **Returns** (TextRect[] or null): one box per line, or null if measuring failed
- **Illustrator:** [`PathItem.duplicate()`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitemduplicate), [`TextFrameItem.createOutline()`](https://ai-scripting.docsforadobe.dev/jsobjref/TextFrameItem/#textframeitemcreateoutline), [`PathItem.remove()`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitemremove), [`TextFrameItem.contents`](https://ai-scripting.docsforadobe.dev/jsobjref/TextFrameItem/#textframeitemcontents)

### `walk(it)`

*Helper inside `textLineRects`.* Collects the bounds of every outlined letter.

- `it` (PageItem): a group or path
- **Illustrator:** [`PageItem.typename`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemtypename), [`Layer.pageItems, GroupItem.pageItems`](https://ai-scripting.docsforadobe.dev/jsobjref/Layer/#layerpageitems), [`PageItem.geometricBounds`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemgeometricbounds)

### `itemRings(item)`

Reads a document path's outline back as rings.

- `item` (PathItem or CompoundPathItem): the path
- **Returns** (Rings): the outlines in SVG units
- **Illustrator:** [`PageItem.typename`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemtypename), [`CompoundPathItem.pathItems`](https://ai-scripting.docsforadobe.dev/jsobjref/CompoundPathItem/#compoundpathitempathitems), [`PathItem.pathPoints`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitempathpoints), [`PathPoint.anchor`](https://ai-scripting.docsforadobe.dev/jsobjref/PathPoint/#pathpointanchor)

### `subtractFront(back, front)`

Cuts one path out of another with Pathfinder (Minus Front), keeping a hidden backup. Used only when range_selected_as_dot is false.

- `back` (PathItem or CompoundPathItem): the path to cut
- `front` (PathItem or CompoundPathItem): the path to cut out
- **Returns** (PathItem or CompoundPathItem or null): the result, or null if it failed
- **Illustrator:** [`PathItem.duplicate()`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitemduplicate), [`ElementPlacement`](https://ai-scripting.docsforadobe.dev/jsobjref/scripting-constants/#elementplacement), [`PageItem.hidden`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemhidden), [`PageItem.parent`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemparent), [`GroupItems.add()`](https://ai-scripting.docsforadobe.dev/jsobjref/GroupItems/#groupitemsadd), [`PathItem.move()`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitemmove), [`Document.selection`](https://ai-scripting.docsforadobe.dev/jsobjref/Document/#documentselection), [`PageItem.selected`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemselected), `app.executeMenuCommand()`, [`PageItem.typename`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemtypename), [`Layer.pageItems, GroupItem.pageItems`](https://ai-scripting.docsforadobe.dev/jsobjref/Layer/#layerpageitems), [`PathItem.remove()`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitemremove)

### `rgb(setting)`

Makes an Illustrator color from a color setting.

- `setting` (string): a color (see parseColor)
- **Returns** (RGBColor): the color
- **Throws** (Error): if the setting isn't a color
- **Illustrator:** [`RGBColor`](https://ai-scripting.docsforadobe.dev/jsobjref/RGBColor/#rgbcolorred)

### `docBoundsOf(shape)`

Gets an SVG shape's bounds in the document.

- `shape` (Shape): an SVG shape
- **Returns** (Bounds): the bounds

### `collectShapes(items, out)`

Collects closed paths and compound paths, looking inside groups and layers.

- `items` (Array.<(PageItem or Layer)>): items or layers
- `out` (Array.<(PathItem or CompoundPathItem)>): receives the paths
- **Illustrator:** [`PageItem.typename`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemtypename), [`Layer.pageItems, GroupItem.pageItems`](https://ai-scripting.docsforadobe.dev/jsobjref/Layer/#layerpageitems), [`PageItem.hidden`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemhidden), [`PathItem.closed, clipping, guides`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitemclosed)

### `applyPathStyle(item, st)`

Sets a path's fill, border color and border width, and rounds the border's corners.

- `item` (PathItem or CompoundPathItem): the path
- `st` (PathStyle): { fill, stroke, width }
- **Illustrator:** [`PageItem.typename`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemtypename), [`CompoundPathItem.pathItems`](https://ai-scripting.docsforadobe.dev/jsobjref/CompoundPathItem/#compoundpathitempathitems), [`PathItem.fillColor, strokeColor, strokeWidth, strokeCap`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitemfillcolor)

### `insideOutline(item, st)`

Draws a path's border inside its edge. Illustrator scripts can't set a stroke's alignment. Instead, a copy of the path with a border twice as wide goes in a group clipped to the path's own shape, right in front of the path, so only the inner half shows. The path itself keeps its fill.

- `item` (PathItem or CompoundPathItem): the path, already styled
- `st` (PathStyle): { fill, stroke, width }
- **Returns** (boolean): true if it worked; if not, the path keeps its centered border
- **Illustrator:** [`PathItem.duplicate()`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitemduplicate), [`GroupItem.clipped`](https://ai-scripting.docsforadobe.dev/jsobjref/GroupItem/#groupitemclipped), [`PathItem.clipping`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitemclipping)

### `partsOf(it)`

*Helper inside `insideOutline`.* Gets the separate outlines of a path.

- `it` (PathItem or CompoundPathItem): the path
- **Returns** (PathItem[]): its outlines

### `collectLayerItems(layers, out)`

Collects the visible items on visible layers, except the script's own layers.

- `layers` (Layers): the layers
- `out` (PageItem[]): receives the items
- **Illustrator:** [`Layer.visible, Layer.locked`](https://ai-scripting.docsforadobe.dev/jsobjref/Layer/#layervisible), [`Layer.pageItems, GroupItem.pageItems`](https://ai-scripting.docsforadobe.dev/jsobjref/Layer/#layerpageitems), [`PageItem.hidden`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemhidden), [`PathItem.closed, clipping, guides`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitemclosed)

### `artBounds(items)`

Gets the bounds around several document items.

- `items` (PageItem[]): the items
- **Returns** (Bounds): the bounds
- **Illustrator:** [`PageItem.geometricBounds`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemgeometricbounds)

### `svgBounds(list)`

Gets the bounds around several SVG shapes.

- `list` (Shape[]): the shapes
- **Returns** (Object): { minX, minY, maxX, maxY } in SVG units

## Restoring the original art

### `restoreOrSnapshot()`

Restores the original art from the hidden snapshot or, on the first run, takes the snapshot.

- **Returns** (boolean): true if it restored, false if it took the snapshot
- **Illustrator:** [`Document.layers`](https://ai-scripting.docsforadobe.dev/jsobjref/Document/#documentlayers), [`Layer.pageItems, GroupItem.pageItems`](https://ai-scripting.docsforadobe.dev/jsobjref/Layer/#layerpageitems), [`PageItem.locked`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemlocked), [`PathItem.remove()`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitemremove), [`Layers.add()`](https://ai-scripting.docsforadobe.dev/jsobjref/Layers/#layersadd), [`PathItem.duplicate()`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitemduplicate), [`ElementPlacement`](https://ai-scripting.docsforadobe.dev/jsobjref/scripting-constants/#elementplacement), [`Document.selection`](https://ai-scripting.docsforadobe.dev/jsobjref/Document/#documentselection)

### `takeSnapshot()`

Copies all the art to a hidden, locked layer, so later runs can restore it.

- **Illustrator:** [`Layer.pageItems, GroupItem.pageItems`](https://ai-scripting.docsforadobe.dev/jsobjref/Layer/#layerpageitems), [`Document.layers`](https://ai-scripting.docsforadobe.dev/jsobjref/Document/#documentlayers), [`Layers.add()`](https://ai-scripting.docsforadobe.dev/jsobjref/Layers/#layersadd), [`zOrder()`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitemzorder), [`ZOrderMethod`](https://ai-scripting.docsforadobe.dev/jsobjref/scripting-constants/#zordermethod), [`PathItem.duplicate()`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitemduplicate), [`ElementPlacement`](https://ai-scripting.docsforadobe.dev/jsobjref/scripting-constants/#elementplacement), [`PageItem.typename`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemtypename), [`PathItem.remove()`](https://ai-scripting.docsforadobe.dev/jsobjref/PathItem/#pathitemremove), [`PageItem.hidden`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemhidden), [`Layer.visible, Layer.locked`](https://ai-scripting.docsforadobe.dev/jsobjref/Layer/#layervisible)

### `eachArtLayer(fn)`

Calls a function for every layer and sublayer except the script's own.

- `fn` (Function): called as fn(layer, path) with the layer open for editing

### `walk(layers, prefix)`

*Helper inside `eachArtLayer`.* Goes through layers and their sublayers.

- `layers` (Layers): the layers
- `prefix` (string): path of the parent layer, or ''
- **Illustrator:** [`Document.layers`](https://ai-scripting.docsforadobe.dev/jsobjref/Document/#documentlayers)

### `withLayerOpen(layer, fn)`

Unlocks and shows a layer and its parents while a function runs, then puts them back as they were.

- `layer` (Layer): the layer
- `fn` (Function): what to run
- **Illustrator:** [`PageItem.typename`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemtypename), [`PageItem.parent`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemparent), [`Layer.visible, Layer.locked`](https://ai-scripting.docsforadobe.dev/jsobjref/Layer/#layervisible)

### `removeScriptLayers(keep)`

Deletes the layers that earlier runs added.

- `keep` (Layer or null): a layer to leave alone (the snapshot)
- **Illustrator:** [`Document.layers`](https://ai-scripting.docsforadobe.dev/jsobjref/Document/#documentlayers), [`Layer.visible, Layer.locked`](https://ai-scripting.docsforadobe.dev/jsobjref/Layer/#layervisible), [`Layer.remove()`](https://ai-scripting.docsforadobe.dev/jsobjref/Layer/#layerremove)

### `inScriptLayer(item)`

Tests whether an item is on one of the script's own layers.

- `item` (PageItem): the item
- **Returns** (boolean): true if it is
- **Illustrator:** [`PageItem.typename`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemtypename), [`PageItem.parent`](https://ai-scripting.docsforadobe.dev/jsobjref/PageItem/#pageitemparent)

### `newLayer(name)`

Adds a named layer on top of the others.

- `name` (string): the layer's name
- **Returns** (Layer): the new layer
- **Illustrator:** [`Document.layers`](https://ai-scripting.docsforadobe.dev/jsobjref/Document/#documentlayers), [`Layers.add()`](https://ai-scripting.docsforadobe.dev/jsobjref/Layers/#layersadd)

## The setup screen

### `showDialog(svgPath, fromSelection)`

Shows the setup screen and checks what was entered.

- `svgPath` (string): SVG to start with, or ''
- `fromSelection` (boolean): true if art was selected, which sets the map's position
- **Returns** (RunOptions or null): the chosen options, or null if canceled
- **Illustrator:** [`Window`](https://extendscript.docsforadobe.dev/user-interface-tools/window-object/), [`add() for controls`](https://extendscript.docsforadobe.dev/user-interface-tools/types-of-controls/), [`Window.show(), update(), close()`](https://extendscript.docsforadobe.dev/user-interface-tools/window-object/#show), [`alert()`](https://extendscript.docsforadobe.dev/extendscript-tools-features/user-notification-dialogs/#alert), [`File`](https://extendscript.docsforadobe.dev/file-system-access/file-object/), [`confirm()`](https://extendscript.docsforadobe.dev/extendscript-tools-features/user-notification-dialogs/#confirm), [`Folder`](https://extendscript.docsforadobe.dev/file-system-access/folder-object/)

### `attrRow(label, value, tip)`

*Helper inside `showDialog`.* Adds a labeled attribute field to the Source SVG section.

- `label` (string): the field's label
- `value` (string): its starting value
- `tip` (string): help shown when the pointer rests on it
- **Returns** (EditText): the field
- **Illustrator:** [`add() for controls`](https://extendscript.docsforadobe.dev/user-interface-tools/types-of-controls/)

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
- **Illustrator:** [`File`](https://extendscript.docsforadobe.dev/file-system-access/file-object/), [`File.open(), read(), write(), seek(), close()`](https://extendscript.docsforadobe.dev/file-system-access/file-object/#fileopen)

### `currentGeoid()`

*Helper inside `showDialog`.* Gets the GEOID chosen in the list.

- **Returns** (string or null): the GEOID, or null for the whole state

### `browse.onClick()`

*Helper inside `showDialog`.* Lets the user choose the source SVG, then reloads the district list.

- **Illustrator:** [`File.openDialog()`](https://extendscript.docsforadobe.dev/file-system-access/file-object/#fileopendialog)

### `field.onChange()`

*Helper inside `showDialog`.* Reloads the district list after the SVG or an attribute field changes.

### `outBrowse.onClick()`

*Helper inside `showDialog`.* Lets the user choose the output folder.

- **Illustrator:** [`Folder`](https://extendscript.docsforadobe.dev/file-system-access/folder-object/)

### `syncFields()`

*Helper inside `showDialog`.* Keeps the setup screen in step with its choices: describes the chosen label point method, and grays out fields that aren't in use.

### `outputPrefsFile()`

*Helper inside `showDialog`.* Gets the small file that remembers the output folder.

- **Returns** (File): the file, which may not exist yet
- **Illustrator:** [`File`](https://extendscript.docsforadobe.dev/file-system-access/file-object/), [`Folder`](https://extendscript.docsforadobe.dev/file-system-access/folder-object/)

### `rememberedOutput()`

*Helper inside `showDialog`.* Gets the output folder to start with: the setting, or else the last one used.

- **Returns** (string): the folder's path, or ''
- **Illustrator:** [`File.open(), read(), write(), seek(), close()`](https://extendscript.docsforadobe.dev/file-system-access/file-object/#fileopen)

### `rememberOutput(path)`

*Helper inside `showDialog`.* Remembers an output folder for next time.

- `path` (string): the folder's path
- **Illustrator:** [`File.open(), read(), write(), seek(), close()`](https://extendscript.docsforadobe.dev/file-system-access/file-object/#fileopen)

### `autoOr(text)`

*Helper inside `showDialog`.* Reads a number typed in a field.

- `text` (string): the field's text
- **Returns** (number or string): the number, or 'auto' if it isn't above 0

### `row(parent, label, value, chars, tip)`

*Helper inside `showDialog`.* Adds a labeled field to a section.

- `parent` (Object): the section
- `label` (string): the field's label
- `value` (string): its starting value
- `chars` (number): its width in characters
- `tip` (string): help shown when the pointer rests on it
- **Returns** (EditText): the field
- **Illustrator:** [`add() for controls`](https://extendscript.docsforadobe.dev/user-interface-tools/types-of-controls/)

### `makeProgress(total)`

Shows a small progress window for a single run.

- `total` (number): how many shapes there are
- **Returns** (Object): { update, close }
- **Illustrator:** [`Window`](https://extendscript.docsforadobe.dev/user-interface-tools/window-object/), [`add() for controls`](https://extendscript.docsforadobe.dev/user-interface-tools/types-of-controls/), [`Window.show(), update(), close()`](https://extendscript.docsforadobe.dev/user-interface-tools/window-object/#show)

### `update(i)`

*Helper inside `makeProgress`.* Moves the progress bar.

- `i` (number): shapes done so far
- **Illustrator:** [`Window.show(), update(), close()`](https://extendscript.docsforadobe.dev/user-interface-tools/window-object/#show)

### `close()`

*Helper inside `makeProgress`.* Closes the progress window.

- **Illustrator:** [`Window.show(), update(), close()`](https://extendscript.docsforadobe.dev/user-interface-tools/window-object/#show)
