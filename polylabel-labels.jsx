/**
 * @file polylabel-labels.jsx — Adobe Illustrator (ExtendScript, ES3)
 *
 * Labels each shape of a Census SVG midway between the middle of its medial axis (the
 * line down its center) and its "pole of inaccessibility" (the point inside the shape
 * farthest from its edges), or at the middle of the medial axis where the line between
 * them runs too close to an edge. This is the Weighted method. The pole is found with a
 * port of Mapbox's polylabel (https://github.com/mapbox/polylabel, ISC license). The
 * setup screen offers seven other methods; see label_point_method below.
 *
 * Label text comes from an attribute on each SVG <path>, by default fme:NAMELSAD
 * (e.g. "Congressional District 07"). Illustrator drops such attributes when it
 * opens an SVG, so this script reads the SVG file itself, finds each path's label point
 * from the file's geometry, and maps it onto the art in the open document.
 *
 * Each shape gets one label, starting centered on its label point (same font size for
 * both kinds) and moved only to avoid overlaps:
 *   Label 1, only for the selected district (its GEOID attribute = selected_geoid):
 *            regex ([^\s]+)\s([^\s]+)$, zeros trimmed from group 2
 *            "Congressional District 07" -> "District 7"
 *            Best fit: if the one-line label leaves the shape, group 2 moves to a
 *            second line, centered under group 1 ("District" / "7").
 *   Label 2, every other shape: regex \d+$, leading zeros trimmed
 *            "...District 07" -> "7"
 *            A path with no GEOID is a range of districts merged into one
 *            shape; it shows its whole value: "28-39, 41-47".
 * The map paths are also colored: default and selected colors and stroke
 * widths are set in the Styling section below.
 *
 * SVG layouts:
 *   One group of paths: every path is a district; no range shapes.
 *   Two groups (combined): the group whose id ends "with_range" is the map and may
 *   hold range shapes. The other group (every district) is hidden. If the selected
 *   GEOID is not on the map, a dot marks it (placed using its path in the hidden
 *   group) and its number is dropped from the range label:
 *   "28-39, 41-47" with 0642 selected -> "28-39, 41, 43-47".
 *
 * Use:
 *   1. Open the SVG in Illustrator. Don't move or scale parts of the map
 *      independently (moving or scaling the whole map is fine).
 *   2. Either select nothing, or (if the document holds other art such as a
 *      legend or frame) select just the map shapes.
 *   3. File > Scripts > Other Script... and pick this file.
 */

#target illustrator

/**
 * Does one complete labeling run: restores the original art, shows the setup screen (unless
 * given a preset), reads the SVG, colors the map, places the labels, saves the files and
 * reports a summary. The settings and every function except the driver live inside it.
 *
 * One labeling run. preset = null: interactive (dialog, alerts, Save dialog).
 * It returns { automate: opts } when the dialog's Automate box is ticked; the
 * driver at the end of the file then calls it once per list entry with those
 * options (automated: no dialog, no alerts, no Save dialog) and gets back a result.
 *
 * @param {RunOptions|null} preset - null for an interactive run, or the options of an
 *   automated run
 * @returns {Object|RunResult|undefined} { automate: RunOptions } when Automate was ticked; a
 *   RunResult from an automated run; otherwise nothing
 * @throws {Object} { polylabelAbort, message } when an automated run can't continue
 */
function polylabelRun(preset) {

// ============================================================================
// Settings
// ============================================================================

// You don't need to change anything here to use the script: the setup screen that opens
// when it starts covers the usual choices. The settings marked (setup screen) are only
// that screen's starting values. The rest can be changed only here.
// Colors, borders and fonts are in the Styling section below.
//
//   Colors    a hex value such as '7ea9d6', or 'black' or 'white'
//   Sizes     a number in points, or 'auto' to fit the size of the map
//   On/off    true or false
//
// "Label 1" is the selected district's label, such as "District 23".
// "Label 2" is every other district's label, such as "23".

// ---- Which district is selected ----
// (setup screen) The entry the district list starts on, as a GEOID in quotes: the state's
// two digits, then the district's two. null, or a GEOID that isn't in the SVG, starts it
// on the first entry, the whole state.
var selected_geoid = '0646';

// ---- Attributes to read from the SVG ----
// (setup screen) The names of the attributes on each <path>.
var label_attribute = 'fme:NAMELSAD';      // Name Attribute: the label text, "Congressional District 23"
var geoid_attribute = 'fme:GEOID';         // GEOID Attribute: each district's ID, "0623"
var statefp_attribute = 'fme:STATEFP';     // State Attribute: the state's code, "06"

// ---- Where labels go ----
// (setup screen) Where each label starts:
//   'selective'  the horizontal midpoint of the medial axis: the point on the district's spine
//                midway between its left and right ends; the pole where that is too close to
//                the district's edge
//   'hybrid'     the geographic midpoint (the center of the district's area), or where that is
//                outside the district or too close to its edge, the nearest point to it with
//                enough room, on the line to the pole
//   'weighted'   part of the way (see weighted_position) along the line from the 'medial' point to
//                the pole, if every point of it has enough room; otherwise the same as 'medial'
//   'medial'     medial axis: halfway along the district's spine, the longest line down its
//                center, or the nearest point of it with enough room
//   'midpoint'   the geographic midpoint, unaltered. For testing point placement only, not for
//                finished maps: it can be outside a curved district
//   'pole'       pole of inaccessibility, the point farthest from the district's edges
//   'skeleton'   straight skeleton: the last place left when every side of the district moves
//                inward at the same speed; the pole where that is too close to its edge
//   'triangles'  constrained Delaunay triangulation: the center of the largest triangle with
//                enough room, when the district is divided into triangles between its corners
var label_point_method = 'weighted';
// (setup screen) Weighted only: how far along the line, in percent. 0 = at the medial axis
// point, 100 = at the pole.
var weighted_position = 50;
// Every method except 'midpoint' and 'pole': the least room a label point needs, as a share of
// the pole's distance to the nearest edge. 0.5 = at least half. Higher values replace a method's
// first choice more often; 0 replaces it only when it is outside the district.
var selective_min_clearance = 0.5;
var prefer_largest_polygon = true;         // a district in several pieces is labeled on its largest piece
// A label that would overlap another moves to the nearest clear spot, on its own district
// if possible. A label that leaves its district gets a leader line back to it.
var shift_overlapping_labels = true;       // false = leave every label where it starts, even if labels overlap
var horizontal_preference = 2;             // above 1, labels move sideways rather than up or down; 1 = no preference
var label_gap = 0.15;                      // least space between labels, as a share of the font size
var label_shrink_max = 0.07;               // most a label may shrink to fit (0.07 = 7%); 0 = never

// ---- Leader lines ----
var leader_text_gap = 0.1;                 // gap between the line and the text, as a share of the font size
var leader_clearance = 0.8;                // space the selected label's leader tries to keep from other labels, as a fraction of the font size; 0 = take the nearest spot
var leader_min_length = 0.5;               // shortest line allowed, as a share of the font size

// ---- Ranges ----
// Some SVGs merge several districts into one shape, a range, labeled "28-39, 41-47". Such
// an SVG has two groups of paths: the map, whose id ends with range_group_suffix, and a
// hidden group that holds every district. An SVG with one group has no ranges.
var range_group_suffix = 'with_range';
var wrap_range_labels = true;              // a long range label may wrap at its commas
// A selected district inside a range is marked with a dot, and a leader line joins the dot
// to its label. false = draw the district itself on top of the range instead.
var range_selected_as_dot = true;
var middot_size = 0.68;                    // the dot's diameter, as a multiple of the font size
var callout_prefer_blank = true;           // put that label in a blank area, off the map, if there is one near enough
// The next three don't apply to MyCD.
var callout_beside_dot = true;             // put that label right beside the dot, with no leader line, if there is room
var range_labels_outside = true;           // put a range's label outside it, on two lines, with an arrow; false = on the range
var range_label_arrow = true;              // false = a plain leader line for those labels

// ---- Files to save ----
// Files are named after the selected district (0623.svg, 0623.png), or after the state
// (06.svg, 06.png) when the whole state is chosen.
var export_classed_svg = true;             // (setup screen) save an SVG whose colors and text sizes can be edited in its <style> block
var export_png = true;                     // (setup screen) save a PNG image
var export_margin = 0.05;                  // blank margin on every side of the SVG and PNG, as a share of the drawing's longer side (0.05 = 5%); 0 = none
// (setup screen) The PNG is made as large as fits inside this width and height, in pixels,
// margin included, without changing its proportions.
var png_max_width = 2400;
var png_max_height = 2400;
// (setup screen) MyCD: a small PNG with larger labels. When it is ticked, these replace the
// maximum width and height above, empty canvas is added around the map so the PNG is exactly
// this size, and the label size is multiplied by mycd_font_scale.
var mycd = false;
var mycd_png_max_width = 308;
var mycd_png_max_height = 264;
var mycd_outline_px = 1;                   // width of the selected district's outline, in pixels of the PNG
var mycd_font_scale = 2;
// MyCD draws no leader lines, which would be too thin to see. The selected label is always
// shown. Another label is hidden, smallest districts first, if there is no clear spot where at
// least this share of it is on its own district (0.5 = half).
var mycd_min_on_district = 0.5;
var mycd_min_on_range = 0.3;               // the same for a range label that has no spot at that share
// Before hiding a label, MyCD tries smaller text. How small depends on how well the text color
// stands out from the fills behind it, as a W3C (WCAG 2) contrast ratio. WCAG names no smallest
// font size, so the two pixel sizes are this script's own; lower them to fit more labels in.
//   7:1 or more (level AAA)     down to mycd_min_font_px_aaa
//   4.5:1 or more (level AA)    down to mycd_min_font_px_aa
//   less than 4.5:1             never smaller: WCAG allows that only for large text
// A map whose full-size text would be smaller than that gets larger text.
var mycd_min_font_px_aaa = 7;              // smallest text, in pixels of the PNG
var mycd_min_font_px_aa = 8;
var png_transparent = true;                // true = transparent background, false = white
var output_folder = '';                    // (setup screen) where to save; '' = the last folder used, if any
var automate = false;                      // (setup screen) make and save a map for every entry in the district list

// ============================================================================
// Styling
// ============================================================================

// ---- Colors and borders ----
// Every district except the selected one.
var default_label_fill = 'black';          // text color of label 2
var default_path_fill = '7ea9d6';          // district color
var default_path_stroke_color = 'white';   // border color
var default_path_stroke_width = 'auto';    // border width
// The selected district.
var selected_label_fill = '77050b';        // text color of label 1
var selected_path_fill = 'fcfaf2';         // district color
var selected_path_stroke_color = 'auto';   // outline color ('auto' = the color of the district's label)
var selected_path_stroke_width = 'auto';   // border width ('auto' = twice the default one; MyCD: mycd_outline_px)
var selected_path_stroke_align = 'inside'; // 'inside' = the outline stays within the district; 'center' = half of it lies outside

// ---- Label text ----
var label_font_size = 'auto';              // (setup screen) font size of an ordinary label; 'auto' = 2.6% of the map's width (MyCD: 2.125%, before it is doubled)
var label_1_bold = true;                   // label 1 in bold
// These follow the Census Bureau's district maps. They don't apply to MyCD.
var label_1_italic = true;                 // label 1 in italics as well; needs label_1_bold
var label_1_caps = true;                   // label 1 in capitals: "DISTRICT 23"
var selected_label_scale = 1.2;            // label 1's size, as a multiple of the font size
var label_tight_scale = 0.82;              // size of a label in a tight district, as a share of the font size; 1 = same as the others
var label_tight_room = 0.63;               // a district is tight if its widest spot is closer to its edges than this many times the font size
var css_font_family = '"Myriad Pro", Arial, sans-serif';   // fonts named in the saved SVG, first choice first

// ---- Leader line style ----
var leader_line_color = 'auto';            // 'auto' = the color of the label's text
var leader_line_width = 'auto';            // 'auto' = the width of the district's border

/**
 * Reads a color setting: black, white, or a hex value with three or six digits. Throws an
 * error for anything else.
 *
 * @param {string} s - the setting
 * @returns {number[]} [red, green, blue], each 0 to 255
 * @throws {Error} if the setting isn't a color
 */
function parseColor(s) {
    var named = { black: '000000', white: 'ffffff' };
    var v = String(s).replace(/^\s+|\s+$/g, '').toLowerCase();
    if (named[v]) v = named[v];
    v = v.replace(/^#/, '');
    if (/^[0-9a-f]{3}$/.test(v)) v = v.charAt(0) + v.charAt(0) + v.charAt(1) + v.charAt(1) + v.charAt(2) + v.charAt(2);
    if (!/^[0-9a-f]{6}$/.test(v)) throw new Error('Not a color: ' + s);
    return [parseInt(v.substr(0, 2), 16), parseInt(v.substr(2, 2), 16), parseInt(v.substr(4, 2), 16)];
}

/**
 * Converts a color setting to CSS form.
 *
 * @param {string} setting - a color (see parseColor)
 * @returns {string} such as "#7ea9d6"
 * @throws {Error} if the setting isn't a color
 */
function hexColor(setting) {
    var c = parseColor(setting), out = '#';
    for (var i = 0; i < 3; i++) out += (c[i] < 16 ? '0' : '') + c[i].toString(16);
    return out;
}

/**
 * Works out a color's relative luminance, as WCAG 2 defines it.
 *
 * @param {string} setting - a color (see parseColor)
 * @returns {number} 0 for black to 1 for white
 */
function relativeLuminance(setting) {
    var c = parseColor(setting), share = [0.2126, 0.7152, 0.0722], sum = 0;
    for (var i = 0; i < 3; i++) {
        var v = c[i] / 255;
        sum += share[i] * (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    }
    return sum;
}

/**
 * Works out the WCAG 2 contrast ratio of two colors.
 *
 * @param {string} a - a color (see parseColor)
 * @param {string} b - the other color
 * @returns {number} 1 (no contrast) to 21 (black on white)
 */
function contrastRatio(a, b) {
    var x = relativeLuminance(a), y = relativeLuminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/**
 * Words a contrast ratio for the run summary, with the WCAG 2 level it meets for text of any size.
 *
 * @param {number} ratio - the contrast ratio
 * @returns {string} such as "8.5:1 (AAA)"
 */
function contrastText(ratio) {
    // Rounded down, so a ratio just short of a level never reads as if it met it.
    return Math.floor(ratio * 10) / 10 + ':1 (' + (ratio >= 7 ? 'AAA' : (ratio >= 4.5 ? 'AA' : 'below AA')) + ')';
}

/**
 * Raises the MyCD font size if the text would come out smaller than its contrast allows. Both
 * labels are counted against the unselected fill, the background with the least contrast, so
 * every map of a state gets the same size.
 *
 * @param {number} fontSize - the font size, in any unit
 * @param {number} unitsPerPx - how many of those units one pixel of the PNG is
 * @returns {number} the font size to use, in the same unit
 */
function mycdFontSize(fontSize, unitsPerPx) {
    var low = Math.min(contrastRatio(default_label_fill, default_path_fill), contrastRatio(selected_label_fill, default_path_fill));
    return Math.max(fontSize, (low >= 7 ? mycd_min_font_px_aaa : mycd_min_font_px_aa) * unitsPerPx);
}

/**
 * Works out how small a MyCD label may be, from its contrast ratio.
 *
 * @param {number} ratio - the label's lowest WCAG 2 contrast ratio
 * @param {number} fullPx - its full font size in pixels of the PNG
 * @returns {number} the smallest size to use, as a share of full size: 1 = never smaller
 */
function smallestScale(ratio, fullPx) {
    var px = ratio >= 7 ? mycd_min_font_px_aaa : (ratio >= 4.5 ? mycd_min_font_px_aa : fullPx);
    return Math.min(1, Math.ceil(1000 * px / fullPx) / 1000);
}

/**
 * Lists the colors behind a label: the fill of every district it touches, and the page color if
 * part of it is off the map.
 *
 * @param {Box} box - the label's box
 * @param {Object[]} shapes - the drawn districts: { rings, fill, minX, minY, maxX, maxY }
 * @param {string} page - the page color
 * @returns {string[]} the colors, each once
 */
function colorsBehind(box, shapes, page) {
    var found = [], on = [], k, i;
    /**
     * Adds a color to the list if it isn't there yet.
     *
     * @param {string} color - the color
     */
    function add(color) {
        for (var n = 0; n < found.length; n++) if (found[n] === color) return;
        found.push(color);
    }
    for (k = 0; k < shapes.length; k++) {
        var s = shapes[k];
        if (box.x + box.hw < s.minX || box.x - box.hw > s.maxX || box.y + box.hh < s.minY || box.y - box.hh > s.maxY) continue;
        var crossed = rectTouchesRings(box.x, box.y, box.hw, box.hh, s.rings);
        if (!crossed && !insideRings(box.x, box.y, s.rings)) continue;
        add(s.fill);
        on.push(s);
        if (!crossed) return found;   // wholly inside this district
    }
    // Part of the label may be off the map: look at its corners, the middles of its sides and
    // its center.
    for (var a = -1; a <= 1; a++) for (var b = -1; b <= 1; b++) {
        for (i = 0; i < on.length; i++) if (insideRings(box.x + a * box.hw, box.y + b * box.hh, on[i].rings)) break;
        if (i === on.length) { add(page); return found; }
    }
    return found;
}

/**
 * Checks every label's text color against the colors behind it, as WCAG 2.2 success criterion
 * 1.4.3 (level AA) describes. Every label has to reach the 4.5:1 needed by normal text, even if
 * it is large enough for the 3:1 rule, because a map may be shown smaller than it was saved.
 *
 * @param {Object[]} labels - the labels as drawn: { name, color, box }
 * @param {Object[]} shapes - the drawn districts: { rings, fill }
 * @param {string} page - the page color behind the map
 * @returns {ContrastCheck} the results
 */
function checkContrast(labels, shapes, page) {
    var r = { total: labels.length, failed: 0, lowest: null, groups: [] }, k, i, j;
    for (k = 0; k < shapes.length; k++) {
        var s = shapes[k];
        s.minX = s.minY = Infinity; s.maxX = s.maxY = -Infinity;
        for (i = 0; i < s.rings.length; i++) for (j = 0; j < s.rings[i].length; j++) {
            var v = s.rings[i][j];
            s.minX = Math.min(s.minX, v[0]); s.maxX = Math.max(s.maxX, v[0]);
            s.minY = Math.min(s.minY, v[1]); s.maxY = Math.max(s.maxY, v[1]);
        }
    }
    for (k = 0; k < labels.length; k++) {
        // The color behind the label that it stands out from least.
        var colors = colorsBehind(labels[k].box, shapes, page), low = Infinity, on = page;
        for (i = 0; i < colors.length; i++) {
            var ratio = contrastRatio(labels[k].color, colors[i]);
            if (ratio < low) { low = ratio; on = colors[i]; }
        }
        for (i = 0; i < r.groups.length; i++) if (r.groups[i].color === labels[k].color && r.groups[i].on === on) break;
        if (i === r.groups.length) r.groups.push({ ratio: low, color: labels[k].color, on: on, names: [] });
        r.groups[i].names.push(labels[k].name);
        if (low < 4.5) r.failed++;
        if (r.lowest === null || low < r.lowest) r.lowest = low;
    }
    r.groups.sort(function (a, b) { return a.ratio - b.ratio; });
    for (i = 0; i < r.groups.length; i++)
        r.groups[i].names.sort(function (a, b) { return (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0); });
    return r;
}

/**
 * Words a contrast check's result, naming any labels that fail.
 *
 * @param {ContrastCheck} check - the results
 * @returns {string} such as "W3C contrast check: all 34 labels pass level AA. Lowest ratio 4.7:1 (AA)."
 */
function contrastSummary(check) {
    if (!check.total) return 'W3C contrast check: no labels to check.';
    var s = 'W3C contrast check: ' + (check.failed ? check.failed + ' of ' + check.total + ' label(s) FAIL level AA, which needs 4.5:1.' :
        'all ' + check.total + ' labels pass level AA.') + ' Lowest ratio ' + contrastText(check.lowest) + '.';
    for (var i = 0; i < check.groups.length; i++) if (check.groups[i].ratio < 4.5) s += '\n  Fails: ' + contrastGroupText(check.groups[i]);
    return s;
}

/**
 * Words one group of a contrast check: labels with the same text color and background.
 *
 * @param {Object} g - the group: { ratio, color, on, names }
 * @returns {string} such as "8.5:1 (AAA), black on 7ea9d6: 1, 2, 3"
 */
function contrastGroupText(g) {
    return contrastText(g.ratio) + ', ' + g.color + ' on ' + g.on + ': ' + g.names.join('; ');
}

/**
 * Works out border widths from the map's width: 1/1200 of it (0.5 pt on a 600 pt map, at least
 * 0.45 pt), and twice that for the selected district so its outline stands out.
 *
 * @param {number} mapWidthPt - the map's width in points
 * @returns {Object} { def, sel } in points
 */
function autoStrokeWidths(mapWidthPt) {
    /**
     * Limits a number to a range. No code calls it at present.
     *
     * @param {number} v - the number
     * @param {number} lo - lowest allowed
     * @param {number} hi - highest allowed
     * @returns {number} the limited number
     */
    function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
    /**
     * Rounds a width to the nearest 0.05 pt.
     *
     * @param {number} v - the width
     * @returns {number} the rounded width
     */
    function round(v) { return Math.round(v * 20) / 20; } // nearest 0.05 pt
    // No upper limit: borders keep the same weight relative to the map, however
    // large Illustrator made it on import.
    var def = round(Math.max(0.45, mapWidthPt / 1200));
    return { def: def, sel: round(def * 2) };
}

/**
 * Works out the 'auto' sizes from the map's width, so labels look the same at any map size.
 *
 * 'auto' sizes that grow with the map, so labels read the same whatever size
 * Illustrator gave the map when it opened the SVG (FME SVGs often open several
 * thousand points wide). Reference: a 600 pt-wide map gets 15.5 pt labels, the size on the Census
 * Bureau's maps (MyCD: 12.75 pt, before mycd_font_scale), a 1.5 pt dot and 0.25 pt polylabel
 * precision.
 *
 * @param {number} mapWidthPt - the map's width in points
 * @param {boolean} [small] - true for MyCD
 * @returns {Object} { font, dot, precision } in points
 */
function autoLabelSizes(mapWidthPt, small) {
    var k = mapWidthPt / 600;
    /**
     * Rounds a size to a multiple of a step, and to at least one step.
     *
     * @param {number} v - the size
     * @param {number} step - the step
     * @returns {number} the rounded size
     */
    function r(v, step) { return Math.max(step, Math.round(v / step) * step); }
    return {
        font: r((small ? 12.75 : 15.5) * k, 0.5),
        dot: r(1.5 * k, 0.1),
        precision: Math.max(0.01, 0.25 * k)
    };
}

/**
 * Works out a label's size as a share of the font size: larger for the selected district, smaller
 * for a district too tight for full-size text.
 *
 * @param {boolean} selected - true for the selected district
 * @param {boolean} range - true for a range
 * @param {number} room - distance from the shape's widest spot to its nearest edge
 * @param {number} fontSize - the font size, in the same units as room
 * @returns {number} the share, 1 = the font size
 */
function labelShare(selected, range, room, fontSize) {
    if (selected) return selected_label_scale;
    return !range && room < label_tight_room * fontSize ? label_tight_scale : 1;
}

/**
 * Works out the scale that makes a PNG as large as fits inside a maximum width and height. The
 * same scale is used both ways, so the proportions don't change.
 *
 * @param {number} width - the drawing's width in points
 * @param {number} height - the drawing's height in points
 * @param {number} maxWidth - the PNG's maximum width in pixels
 * @param {number} maxHeight - the PNG's maximum height in pixels
 * @returns {number} the scale in percent (100 = one pixel per point), at most the 776 that
 *   Illustrator allows
 */
function pngFitScale(width, height, maxWidth, maxHeight) {
    return Math.min(776, 100 * maxWidth / width, 100 * maxHeight / height);
}

/**
 * Resolves a size setting. Zero, negative and invalid values count as 'auto'.
 *
 * @param {string|number} setting - 'auto' or a number
 * @param {number} auto - the value 'auto' stands for
 * @returns {number} the size
 */
function sizeFrom(setting, auto) {
    if (setting === 'auto' || setting === null || setting === undefined || setting === '') return auto;
    var v = parseFloat(setting);
    return isNaN(v) || v <= 0 ? auto : v;
}

/**
 * Resolves a border width setting. Unlike sizeFrom, it accepts 0 (no border).
 *
 * @param {string|number} setting - 'auto' or a number
 * @param {number} auto - the value 'auto' stands for
 * @returns {number} the width in points
 */
function strokeWidthFrom(setting, auto) {
    if (setting === 'auto' || setting === null || setting === undefined || setting === '') return auto;
    var n = parseFloat(setting);
    return isNaN(n) ? auto : n;
}

// Styling lives in one <style> block; elements only carry classes and data-*
// attributes, so colors, borders and fonts can be edited after the fact:
//   .district            every district path         (default fill / stroke)
//   .district.range      a range of merged districts (cut around a copied district)
//   .district.selected   the selected district
//   .label               every label                 (font, size, centering)
//   .label-1             the selected district's label ("District 23")
//   .label-2             every other label ("7", "28-39, 41-47")
//   .label-2.range-label a range's label (may be wrapped onto several lines)
//   .pole                optional pole markers
//   .leader              line from a shifted label to its path
//   .leader-1 / .leader-2 its color: label 1's or label 2's text color
//   .arrow               arrowhead on the line from a range's label to the range
//   .marker              dot marking a selected district that sits inside a range
//   .geoid-0646 / .range-28-39-41-47
//                        parent / child: a path, its label(s) and its leader line
//                        share this class, e.g. .geoid-0646 { ... } styles all three
/**
 * Builds the exported SVG's style block from the colors, widths and font settings.
 *
 * @param {CssSettings} css - the values to use
 * @returns {string} the CSS rules
 */
function buildCss(css) {
    return [
        '.district { fill: ' + css.defFill + '; stroke: ' + css.defStroke + '; stroke-width: ' + css.defWidth + '; stroke-linejoin: round; }',
        '.district.range { fill-rule: evenodd; }',
        '.district.selected { fill: ' + css.selFill + '; stroke: ' + css.selStroke + '; stroke-width: ' + (css.selInside ? 2 * css.selWidth : css.selWidth) + '; }' +
            (css.selInside ? '   /* the outer half is clipped away, so half this width shows */' : ''),
        '.label { font-family: ' + css.fontFamily + '; font-size: ' + css.fontSize + 'px; text-anchor: middle; dominant-baseline: central; }',
        '.label-1 { fill: ' + css.selLabel + '; font-weight: ' + (css.bold ? 'bold' : 'normal') + (css.italic ? '; font-style: italic' : '') +
            (css.selScale && css.selScale !== 1 ? '; font-size: ' + fmt(css.fontSize * css.selScale) + 'px' : '') + '; }',
        '.label-2 { fill: ' + css.defLabel + '; }',
        // labels set slightly smaller to separate them or fit their path
        (function () {
            var st = css.sizes || shrinkSteps(css.shrink), r = [];
            for (var q = css.sizes ? 0 : 1; q < st.length; q++)
                r.push('.size-' + Math.round(st[q] * 1000) + ' { font-size: ' + fmt(css.fontSize * st[q]) + 'px; }');
            return r.join('\n    ');
        })(),
        '.pole { fill: #000000; }',
        '.marker { fill: ' + css.selLabel + '; stroke: none; }',
        '.leader { fill: none; stroke-linecap: round; }',
        '.arrow { fill: ' + (css.leaderColor || css.defLabel) + '; stroke: none; }',
        '.leader-1 { stroke: ' + (css.leaderColor || css.selLabel) + '; stroke-width: ' + (css.leaderWidth || css.selWidth) + '; }',
        '.leader-2 { stroke: ' + (css.leaderColor || css.defLabel) + '; stroke-width: ' + (css.leaderWidth || css.defWidth) + '; }'
    ].join('\n    ');
}

// ============================================================================
// Combined algorithms
// ============================================================================

// The setup screen's choices for finding label points. Those with mix: true combine other
// methods; the setup screen marks them.
var LABEL_POINT_METHODS = [
    { id: 'selective', mix: true, text: 'Selective', hint: 'Mix: the horizontal midpoint of the medial axis, or the pole of inaccessibility if that is too near an edge.' },
    { id: 'hybrid', mix: true, text: 'Hybrid', hint: 'Mix: the nearest point to the midpoint that isn\'t near an edge, on a line to the pole of inaccessibility.' },
    { id: 'weighted', mix: true, text: 'Weighted', hint: 'Mix: part of the way from the medial axis point to the pole of inaccessibility, if that line stays clear of the edges.' },
    { id: 'midpoint', text: 'Geographic midpoint', hint: 'For testing only, not finished maps: the unaltered center of the area, which can be outside the district.' },
    { id: 'pole', text: 'Pole of inaccessibility', hint: 'The point farthest from the district\'s edges, so the label is as clear of them as it can be.' },
    { id: 'medial', text: 'Medial axis', hint: 'The middle of the district\'s spine, the line that runs down its center. Follows curved shapes.' },
    { id: 'skeleton', text: 'Straight skeleton', hint: 'The last place left when every side of the district moves inward at the same speed.' },
    { id: 'triangles', text: 'Constrained Delaunay triangulation', hint: 'The center of the largest triangle when the district is divided into triangles between its corners.' }
];

/**
 * Selective: the horizontal midpoint of the medial axis (see medialHorizontalMidpoint), or the
 * pole of inaccessibility where that is too close to the shape's edge (see farEnough).
 *
 * @param {Rings} rings - the shape's outlines
 * @param {Pole} pole - the shape's pole of inaccessibility
 * @returns {Pole} the label point, with replaced = true if it is the pole
 */
function selectivePoint(rings, pole) {
    var mid = medialHorizontalMidpoint(rings);
    if (farEnough(mid, pole)) return mid;
    pole.replaced = true;
    return pole;
}

/**
 * Hybrid: the geographic midpoint, or where that is unsuitable, the nearest suitable point to it
 * on the line to the pole of inaccessibility (see pointTowardPole).
 *
 * @param {Rings} rings - the shape's outlines
 * @param {Pole} pole - the shape's pole of inaccessibility
 * @returns {Pole} the label point, with replaced = true if it isn't the midpoint
 */
function hybridPoint(rings, pole) {
    var mid = shapeMidpoint(rings);
    if (farEnough(mid, pole)) return mid;
    var point = mid ? pointTowardPole(mid, pole, rings) : pole;
    point.replaced = true;
    return point;
}

/**
 * Finds the nearest point to a shape's midpoint that is inside the shape and far enough from
 * its edges, on the straight line from the midpoint to the pole of inaccessibility. Far enough
 * means at least selective_min_clearance times the pole's distance to the nearest edge.
 *
 * A point that is short of that distance by some amount can't have a suitable point nearer
 * than that amount, so each step along the line can safely be that long. The pole itself is
 * always suitable, so there is always an answer.
 *
 * @param {Pole} mid - the midpoint
 * @param {Pole} pole - the pole of inaccessibility
 * @param {Rings} rings - the shape's outlines
 * @returns {Pole} the point
 */
function pointTowardPole(mid, pole, rings) {
    rings = labeledRings(rings);
    var dx = pole.x - mid.x, dy = pole.y - mid.y, length = Math.sqrt(dx * dx + dy * dy);
    var need = selective_min_clearance * pole.distance, least = length / 1000;
    var at = 0, distance = mid.distance;
    while (at < length) {
        at += Math.max(need - distance, least);
        if (at >= length) break;
        var x = mid.x + dx * at / length, y = mid.y + dy * at / length;
        distance = pointToPolygonDist(x, y, rings);
        if (distance > 0 && distance >= need) return { x: x, y: y, distance: distance };
    }
    return pole;
}

/**
 * Weighted: a point part of the way from the medial axis point to the pole of inaccessibility,
 * or the medial axis point where any of the line between them is unsuitable (see
 * pointAlongLine).
 *
 * @param {Rings} rings - the shape's outlines
 * @param {Pole} pole - the shape's pole of inaccessibility
 * @param {number} weight - how far along the line, in percent: 0 = the medial axis point,
 *   100 = the pole
 * @returns {Pole} the label point, with replaced = true if the line was unsuitable
 */
function weightedPoint(rings, pole, weight) {
    var start = medialPoint(rings, pole);
    var along = pointAlongLine(start, pole, rings, weight), point = along || start;
    point.replaced = !along;
    return point;
}

/**
 * Finds a point part of the way along the straight line from a starting point to a shape's pole of
 * inaccessibility, as long as every point of the line is inside the shape and far enough from
 * its edges (see pointTowardPole for what far enough means).
 *
 * A point with room to spare can't have an unsuitable point nearer than that spare room, so
 * each step along the line can safely be that long.
 *
 * @param {Pole} start - the starting point
 * @param {Pole} pole - the pole of inaccessibility
 * @param {Rings} rings - the shape's outlines
 * @param {number} weight - how far along the line, in percent: 0 = the start, 100 = the pole
 * @returns {Pole|null} the point, or null if any part of the line is unsuitable
 */
function pointAlongLine(start, pole, rings, weight) {
    rings = labeledRings(rings);
    var dx = pole.x - start.x, dy = pole.y - start.y, length = Math.sqrt(dx * dx + dy * dy);
    var need = selective_min_clearance * pole.distance, least = length / 1000;
    var at = 0, distance = start.distance;
    while (at < length) {
        if (!(distance > 0 && distance >= need)) return null;
        at += Math.max(distance - need, least);
        if (at < length) distance = pointToPolygonDist(start.x + dx * at / length, start.y + dy * at / length, rings);
    }
    if (weight <= 0) return start;
    if (weight >= 100) return pole;
    var x = start.x + dx * weight / 100, y = start.y + dy * weight / 100;
    return { x: x, y: y, distance: pointToPolygonDist(x, y, rings) };
}

// ============================================================================
// Geographic midpoint algorithm
// ============================================================================

/**
 * Finds a shape's geographic midpoint: the center of its area on the map, its balance point.
 * Holes are left out, and only the largest polygon counts when prefer_largest_polygon is on.
 *
 * The SVG has map coordinates, not latitude and longitude, so this is the center of the shape
 * as drawn. In a curved or C-shaped district it can lie outside the shape: distance is then
 * negative.
 *
 * @param {Rings} rings - the shape's outlines
 * @returns {Pole|null} the midpoint, or null if the shape has no area
 */
function shapeMidpoint(rings) {
    var polys = splitPolygons(rings), used = [], total = 0, sumX = 0, sumY = 0;
    if (prefer_largest_polygon) polys = polys.slice(0, 1);
    for (var p = 0; p < polys.length; p++) {
        for (var k = 0; k < polys[p].rings.length; k++) {
            var ring = polys[p].rings[k], area = 0, mx = 0, my = 0;
            if (!ring.length) continue;
            used.push(ring);
            // Measured from the ring's first point, to keep the numbers small and exact.
            var ox = ring[0][0], oy = ring[0][1];
            for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
                var ax = ring[j][0] - ox, ay = ring[j][1] - oy, bx = ring[i][0] - ox, by = ring[i][1] - oy;
                var f = ax * by - bx * ay;
                area += f; mx += (ax + bx) * f; my += (ay + by) * f;
            }
            if (!area) continue;
            // The first ring is the polygon's outline; the rest are its holes.
            var w = (k === 0 ? 1 : -1) * Math.abs(area);
            total += w;
            sumX += w * (ox + mx / (3 * area));
            sumY += w * (oy + my / (3 * area));
        }
    }
    if (!(total > 0)) return null;
    var x = sumX / total, y = sumY / total;
    return { x: x, y: y, distance: pointToPolygonDist(x, y, used) };
}

// ============================================================================
// Pole of inaccessibility algorithm
// ============================================================================

/**
 * Finds the pole of inaccessibility: the point inside a shape that is farthest from its edges.
 * It covers the shape with square cells and keeps splitting the most promising one until no
 * cell can beat the best point by more than the precision.
 *
 * rings: array of rings, each ring an array of [x, y]. All rings are tested with
 * the even-odd rule, so holes and multi-part shapes (islands) both work.
 * Returns {x, y, distance}: distance is the radius of the largest empty circle.
 *
 * @param {Rings} rings - the shape's outlines, each an array of [x, y] points
 * @param {number} [precision=1] - how close to the true optimum to get, in the rings' units
 *   (default 1)
 * @returns {Pole} the label point
 */
function polylabel(rings, precision) {
    precision = precision || 1.0;
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    var r, i, p;
    for (r = 0; r < rings.length; r++) {
        for (i = 0; i < rings[r].length; i++) {
            p = rings[r][i];
            if (p[0] < minX) minX = p[0];
            if (p[1] < minY) minY = p[1];
            if (p[0] > maxX) maxX = p[0];
            if (p[1] > maxY) maxY = p[1];
        }
    }
    var width = maxX - minX, height = maxY - minY;
    if (!(width > 0) || !(height > 0)) return { x: minX, y: minY, distance: 0 };

    // Every edge as ax, ay, bx, by in one flat array: quicker to scan than rings.
    var segs = [];
    for (r = 0; r < rings.length; r++) {
        var ring = rings[r];
        for (i = 0, p = ring.length - 1; i < ring.length; p = i++) segs.push(ring[i][0], ring[i][1], ring[p][0], ring[p][1]);
    }

    var best = centroidCell(rings);
    var bboxCell = makeCell(minX + width / 2, minY + height / 2, 0, rings);
    if (bboxCell.d > best.d) best = bboxCell;

    var cellSize = Math.max(precision, Math.min(width, height));
    var h = cellSize / 2;
    var queue = new MaxHeap();
    for (var x = minX; x < maxX; x += cellSize) {
        for (var y = minY; y < maxY; y += cellSize) addCell(x + h, y + h, h, 0);
    }

    while (queue.size() > 0) {
        var cell = queue.pop();
        if (cell.d > best.d) best = cell;
        if (cell.max - best.d <= precision) continue;
        h = cell.h / 2;
        addCell(cell.x - h, cell.y - h, h, cell.near);
        addCell(cell.x + h, cell.y - h, h, cell.near);
        addCell(cell.x - h, cell.y + h, h, cell.near);
        addCell(cell.x + h, cell.y + h, h, cell.near);
    }
    return { x: best.x, y: best.y, distance: best.d };

    /**
     * Measures a cell and queues it, or drops it early when it cannot contain a better point.
     *
     * Queue a cell, unless an edge is so close to its center that the cell can
     * neither beat the best point nor contain a better one: then stop measuring
     * at that edge. `near` is the parent cell's nearest edge, tried first because
     * it is usually the one that rules the cell out.
     *
     * @param {number} cx - cell center x
     * @param {number} cy - cell center y
     * @param {number} ch - half the cell's size
     * @param {number} near - index in segs of the parent cell's nearest edge
     */
    function addCell(cx, cy, ch, near) {
        var reach = ch * Math.SQRT2, limit = Math.min(best.d, best.d + precision - reach);
        var limitSq = limit > 0 ? limit * limit : -1;
        if (limitSq > 0 && edgeDistSq(cx, cy, near) < limitSq) return;
        var inside = false, minSq = Infinity, at = 0;
        for (var s = 0; s < segs.length; s += 4) {
            var ay = segs[s + 1], by = segs[s + 3];
            if ((ay > cy) !== (by > cy) && (cx < (segs[s + 2] - segs[s]) * (cy - ay) / (by - ay) + segs[s])) inside = !inside;
            var dsq = edgeDistSq(cx, cy, s);
            if (dsq < minSq) { minSq = dsq; at = s; if (dsq < limitSq) return; }
        }
        var d = minSq === 0 ? 0 : (inside ? 1 : -1) * Math.sqrt(minSq);
        queue.push({ x: cx, y: cy, h: ch, d: d, max: d + reach, near: at });
    }
    /**
     * Squared distance from a point to one edge in the flat segs array.
     *
     * @param {number} px - point x
     * @param {number} py - point y
     * @param {number} s - index in segs where the edge starts
     * @returns {number} squared distance
     */
    function edgeDistSq(px, py, s) {
        var ex = segs[s], ey = segs[s + 1], dx = segs[s + 2] - ex, dy = segs[s + 3] - ey;
        if (dx !== 0 || dy !== 0) {
            var t = ((px - ex) * dx + (py - ey) * dy) / (dx * dx + dy * dy);
            if (t > 1) { ex = segs[s + 2]; ey = segs[s + 3]; }
            else if (t > 0) { ex += dx * t; ey += dy * t; }
        }
        dx = px - ex; dy = py - ey;
        return dx * dx + dy * dy;
    }
}

/**
 * Makes a search cell with its signed distance and the best distance any point in it could
 * have.
 *
 * @param {number} x - center x
 * @param {number} y - center y
 * @param {number} h - half the cell's size (0 for a single point)
 * @param {Rings} rings - the shape's outlines
 * @returns {Cell} the cell
 */
function makeCell(x, y, h, rings) {
    var d = pointToPolygonDist(x, y, rings);
    return { x: x, y: y, h: h, d: d, max: d + h * Math.SQRT2 };
}

/**
 * Makes a cell at the centroid of the shape's largest ring, a good first guess for the search.
 *
 * @param {Rings} rings - the shape's outlines
 * @returns {Cell} the cell
 */
function centroidCell(rings) {
    var ring = rings[0], bestArea = -1, k, i, j, a, b;
    for (k = 0; k < rings.length; k++) {
        var s = 0, rr = rings[k];
        for (i = 0, j = rr.length - 1; i < rr.length; j = i++) s += rr[i][0] * rr[j][1] - rr[j][0] * rr[i][1];
        if (Math.abs(s) > bestArea) { bestArea = Math.abs(s); ring = rr; }
    }
    var area = 0, x = 0, y = 0, f;
    for (i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        a = ring[i]; b = ring[j];
        f = a[0] * b[1] - b[0] * a[1];
        x += (a[0] + b[0]) * f;
        y += (a[1] + b[1]) * f;
        area += f * 3;
    }
    if (area === 0) return makeCell(ring[0][0], ring[0][1], 0, rings);
    return makeCell(x / area, y / area, 0, rings);
}

/**
 * A priority queue of cells. The cell with the highest max always comes out first.
 *
 * @constructor
 */
function MaxHeap() { this.data = []; }

/**
 * Number of cells in the queue.
 *
 * @returns {number} the count
 */
MaxHeap.prototype.size = function () { return this.data.length; };

/**
 * Adds a cell to the queue.
 *
 * @param {Cell} item - a cell with a max value
 */
MaxHeap.prototype.push = function (item) {
    var d = this.data, pos = d.length;
    d.push(item);
    while (pos > 0) {
        var parent = (pos - 1) >> 1;
        if (d[parent].max >= item.max) break;
        d[pos] = d[parent];
        pos = parent;
    }
    d[pos] = item;
};

/**
 * Removes the cell with the highest max.
 *
 * @returns {Cell} that cell
 */
MaxHeap.prototype.pop = function () {
    var d = this.data, top = d[0], last = d.pop();
    var n = d.length;
    if (n > 0) {
        var pos = 0, half = n >> 1;
        while (pos < half) {
            var l = 2 * pos + 1, rgt = l + 1, c = l;
            if (rgt < n && d[rgt].max > d[l].max) c = rgt;
            if (d[c].max <= last.max) break;
            d[pos] = d[c];
            pos = c;
        }
        d[pos] = last;
    }
    return top;
};

// ============================================================================
// Medial axis algorithm
// ============================================================================

// The medial axis of a shape is its skeleton: the centers of every circle that fits inside it
// and touches its edge in two or more places. It is found here from points spaced evenly along
// the outlines: the circles through each triangle of their Delaunay triangulation touch the
// outline at three places with nothing inside them, so their centers lie on the axis.
var MEDIAL_SAMPLES = 600;   // points per shape: more is more exact, but slower

/**
 * Finds the middle of a shape's medial axis: the point halfway along its spine. If that is too
 * close to the shape's edge (see selective_min_clearance), the nearest point along the spine
 * that has enough room is used, or failing that the pole of inaccessibility.
 *
 * The widest point of the medial axis isn't used, because that is the pole of inaccessibility.
 *
 * @param {Rings} rings - the shape's outlines
 * @param {Pole} pole - the shape's pole of inaccessibility
 * @returns {Pole} the point, with replaced = true if it isn't the halfway point
 */
function medialPoint(rings, pole) {
    var spine = medialSpine(rings), used = labeledRings(rings), need = selective_min_clearance * pole.distance, i;
    if (spine.length) {
        var half = spine[spine.length - 1].at / 2, x = spine[0].x, y = spine[0].y;
        for (i = 1; i < spine.length; i++) {
            if (spine[i].at < half) continue;
            var a = spine[i - 1], b = spine[i], t = b.at > a.at ? (half - a.at) / (b.at - a.at) : 0;
            x = a.x + (b.x - a.x) * t;
            y = a.y + (b.y - a.y) * t;
            break;
        }
        var d = pointToPolygonDist(x, y, used);
        if (d > 0 && d >= need) return { x: x, y: y, distance: d };
        spine.sort(function (p, q) { return Math.abs(p.at - half) - Math.abs(q.at - half); });
        for (i = 0; i < spine.length; i++) {
            d = pointToPolygonDist(spine[i].x, spine[i].y, used);
            if (d > 0 && d >= need) return { x: spine[i].x, y: spine[i].y, distance: d, replaced: true };
        }
    }
    pole.replaced = true;
    return pole;
}

/**
 * Finds the horizontal midpoint of a shape's medial axis: the point on its spine midway between
 * the spine's left and right ends. Where a winding spine passes that position more than once,
 * the point with the most room around it is used.
 *
 * @param {Rings} rings - the shape's outlines
 * @returns {Pole|null} the point, or null if the shape has no spine
 */
function medialHorizontalMidpoint(rings) {
    var spine = medialSpine(rings), used = labeledRings(rings), left = Infinity, right = -Infinity, best = null, i;
    for (i = 0; i < spine.length; i++) {
        left = Math.min(left, spine[i].x);
        right = Math.max(right, spine[i].x);
    }
    var middle = (left + right) / 2;
    for (i = 0; i < spine.length; i++) {
        var a = spine[i ? i - 1 : 0], b = spine[i];
        if ((a.x - middle) * (b.x - middle) > 0) continue;
        var t = b.x === a.x ? 0 : (middle - a.x) / (b.x - a.x), y = a.y + (b.y - a.y) * t;
        var d = pointToPolygonDist(middle, y, used);
        if (!best || d > best.distance) best = { x: middle, y: y, distance: d };
    }
    return best;
}

/**
 * Finds the spine of a shape: the longest path along its medial axis. If the shape has several
 * polygons, only the largest is used.
 *
 * @param {Rings} rings - the shape's outlines
 * @returns {Object[]} the points of the spine in order, as { x, y, at }, where at is the distance
 *   from its start; empty if there is none
 */
function medialSpine(rings) {
    var polys = splitPolygons(rings);
    if (!polys.length || !(polys[0].area > 0)) return [];
    var pts = outlineSamples(polys[0].rings, MEDIAL_SAMPLES), tris = delaunayTriangles(pts), nodes = [], sides = {}, i, j;
    for (i = 0; i < tris.length; i++) {
        var t = tris[i], v = pts[t.v[0]], u = pts[v.prev], w = pts[v.next];
        // Is the center inside the shape? The outline's nearest point to it is v, so it is
        // enough to see which side of the outline it is on there.
        var left1 = (v.x - u.x) * (t.y - u.y) - (v.y - u.y) * (t.x - u.x) > 0;
        var left2 = (w.x - v.x) * (t.y - v.y) - (w.y - v.y) * (t.x - v.x) > 0;
        var corner = (v.x - u.x) * (w.y - v.y) - (v.y - u.y) * (w.x - v.x) > 0;
        if (corner ? !(left1 && left2) : !(left1 || left2)) continue;
        var id = nodes.length;
        nodes.push({ x: t.x, y: t.y, r2: t.r2, links: [] });
        // Neighboring triangles are joined, except across the outline itself.
        for (j = 0; j < 3; j++) {
            var a = t.v[j], b = t.v[(j + 1) % 3];
            if (pts[a].next === b || pts[b].next === a) continue;
            var key = Math.min(a, b) + '_' + Math.max(a, b), other = sides[key];
            if (other === undefined) { sides[key] = id; continue; }
            var d = Math.sqrt(Math.pow(nodes[other].x - t.x, 2) + Math.pow(nodes[other].y - t.y, 2));
            nodes[id].links.push([other, d]);
            nodes[other].links.push([id, d]);
        }
    }
    if (!nodes.length) return [];
    /**
     * Measures the distance along the axis from one point to every other.
     *
     * @param {number} from - index of the starting point
     * @returns {number} index of the farthest point; each point's from and at are set
     */
    function measure(from) {
        var far = from, heap = new MaxHeap(), n;
        for (n = 0; n < nodes.length; n++) { nodes[n].at = Infinity; nodes[n].from = -1; }
        nodes[from].at = 0;
        heap.push({ n: from, max: 0 });
        while (heap.size()) {
            var top = heap.pop(), node = nodes[top.n];
            if (-top.max > node.at) continue;
            if (node.at > nodes[far].at) far = top.n;
            for (var l = 0; l < node.links.length; l++) {
                var next = nodes[node.links[l][0]], at = node.at + node.links[l][1];
                if (at < next.at) { next.at = at; next.from = top.n; heap.push({ n: node.links[l][0], max: -at }); }
            }
        }
        return far;
    }
    // From the point farthest from the edges, the farthest point is one end; the farthest from that is the other.
    var start = 0;
    for (i = 1; i < nodes.length; i++) if (nodes[i].r2 > nodes[start].r2) start = i;
    var spine = [], end = measure(measure(start));
    for (i = end; i >= 0; i = nodes[i].from) spine.push({ x: nodes[i].x, y: nodes[i].y, at: nodes[i].at });
    return spine.reverse();
}

/**
 * Places points evenly along a polygon's outlines, each linked to its neighbors. Outlines are
 * followed in the direction that keeps the inside of the polygon on the same side.
 *
 * @param {Rings} rings - the polygon: its outline, then its holes
 * @param {number} count - about how many points to place in all
 * @returns {Object[]} the points as { x, y, prev, next }, where prev and next are indexes
 */
function outlineSamples(rings, count) {
    var total = 0, lengths = [], k, i, j, out = [];
    for (k = 0; k < rings.length; k++) {
        var len = 0, r = rings[k];
        for (i = 0, j = r.length - 1; i < r.length; j = i++) len += Math.sqrt(Math.pow(r[i][0] - r[j][0], 2) + Math.pow(r[i][1] - r[j][1], 2));
        lengths.push(len);
        total += len;
    }
    for (k = 0; k < rings.length; k++) {
        if (!lengths[k]) continue;
        var ring = orientRing(rings[k], k > 0);
        var n = Math.max(6, Math.round(count * lengths[k] / total)), step = lengths[k] / n, first = out.length;
        var at = 0, done = 0, a = ring[0];
        for (i = 1; i <= ring.length && done < n; i++) {
            var b = ring[i % ring.length], side = Math.sqrt(Math.pow(b[0] - a[0], 2) + Math.pow(b[1] - a[1], 2));
            while (done < n && side && done * step < at + side) {
                var t = (done * step - at) / side, id = out.length;
                // Nudged very slightly, as exactly lined-up points make the triangulation ambiguous.
                out.push({ x: a[0] + (b[0] - a[0]) * t + step * 1e-4 * Math.sin(id * 12.9898),
                    y: a[1] + (b[1] - a[1]) * t + step * 1e-4 * Math.sin(id * 78.233), prev: id - 1, next: id + 1 });
                done++;
            }
            at += side;
            a = b;
        }
        if (out.length > first) { out[first].prev = out.length - 1; out[out.length - 1].next = first; }
    }
    return out;
}

// ============================================================================
// Straight skeleton algorithm
// ============================================================================

var SKELETON_CORNERS = 80;   // most corners kept when an outline is simplified first: more is slower

/**
 * Finds a shape's straight skeleton point: the peak of its straight skeleton. If that is too
 * close to the shape's edge (see selective_min_clearance), the pole of inaccessibility is used.
 *
 * @param {Rings} rings - the shape's outlines
 * @param {Pole} pole - the shape's pole of inaccessibility
 * @returns {Pole} the point, with replaced = true if it is the pole instead
 */
function skeletonPoint(rings, pole) {
    var peak = skeletonPeak(rings), d = peak ? pointToPolygonDist(peak.x, peak.y, labeledRings(rings)) : -1;
    if (d > 0 && d >= selective_min_clearance * pole.distance) return { x: peak.x, y: peak.y, distance: d };
    pole.replaced = true;
    return pole;
}

/**
 * Finds the peak of a shape's straight skeleton. The skeleton is traced by the corners of the
 * outline as every side moves inward at the same speed; the peak is the last place left when
 * the outline has shrunk to nothing. It is like the highest point of a roof over the shape.
 *
 * The outline is simplified first. If the shape has several polygons, only the largest is used.
 *
 * @param {Rings} rings - the shape's outlines
 * @returns {Object|null} the peak as { x, y, height }, where height is how far the sides had
 *   moved; null if it could not be found
 */
function skeletonPeak(rings) {
    var poly = splitPolygons(rings)[0], i, k, nodes = [], peak = null, now = 0;
    if (!poly || !(poly.area > 0)) return null;
    var size = Math.sqrt(poly.area), tolerance = size * 0.003, tiny = size * 1e-9, simple, count;
    do {
        simple = [];
        count = 0;
        for (k = 0; k < poly.rings.length; k++) {
            var s = simplifyRing(orientRing(poly.rings[k], k > 0), tolerance);
            if (s.length < 3) continue;
            simple.push(s);
            count += s.length;
        }
        tolerance *= 1.3;
    } while (count > SKELETON_CORNERS);
    // Each node is a corner, and holds the direction of the side that starts there.
    for (k = 0; k < simple.length; k++) {
        var first = nodes.length, m = simple[k].length;
        for (i = 0; i < m; i++) {
            var a = simple[k][i], b = simple[k][(i + 1) % m], len = Math.sqrt(Math.pow(b[0] - a[0], 2) + Math.pow(b[1] - a[1], 2)) || 1;
            nodes.push({ x: a[0], y: a[1], dx: (b[0] - a[0]) / len, dy: (b[1] - a[1]) / len });
        }
        for (i = 0; i < m; i++) { nodes[first + i].next = nodes[first + (i + 1) % m]; nodes[first + i].prev = nodes[first + (i + m - 1) % m]; }
    }
    /**
     * Takes a corner out of its outline.
     *
     * @param {Object} v - the corner
     */
    function drop(v) { v.prev.next = v.next; v.next.prev = v.prev; v.gone = true; }
    /**
     * Tidies every outline after a change: removes sides that have shrunk to nothing and
     * outlines that have vanished, then works out how each corner moves.
     */
    function tidy() {
        var i, v, live = [], seen = [];
        for (i = 0; i < nodes.length; i++) nodes[i].seen = false;
        for (i = 0; i < nodes.length; i++) {
            v = nodes[i];
            if (v.gone || v.seen) continue;
            var start, n, u = v, changed, round, ended = false;
            do { u.seen = true; u = u.next; } while (u !== v);
            do {
                changed = false;
                for (n = 1, u = v; u.next !== v; n++) {
                    var w = u.next;
                    if (Math.abs(w.x - u.x) > tiny || Math.abs(w.y - u.y) > tiny) { u = w; continue; }
                    u.dx = w.dx; u.dy = w.dy;      // this side is gone: the next one starts here
                    drop(w);
                    n--;
                }
                if (n > 1 && Math.abs(v.x - u.x) <= tiny && Math.abs(v.y - u.y) <= tiny) {
                    u.dx = v.dx; u.dy = v.dy;
                    drop(v);
                    v = u;
                    n--;
                }
                // Flat now? Then it has vanished into a line: end at the middle of that line.
                var area = 0, around = 0, sharp = v, least = 2;
                start = u = v;
                do {
                    area += (u.x - v.x) * (u.next.y - v.y) - (u.next.x - v.x) * (u.y - v.y);
                    around += Math.sqrt(Math.pow(u.next.x - u.x, 2) + Math.pow(u.next.y - u.y, 2));
                    round = u.prev.dx * u.dx + u.prev.dy * u.dy;
                    if (round < least) { least = round; sharp = u; }
                    u = u.next;
                } while (u !== start);
                if (n < 3 || Math.abs(area) < size * size * 1e-9) {
                    var left = around / 4, step;
                    for (u = sharp; ; u = u.next) {
                        step = Math.sqrt(Math.pow(u.next.x - u.x, 2) + Math.pow(u.next.y - u.y, 2));
                        if (step >= left || u.next === sharp) break;
                        left -= step;
                    }
                    step = step ? Math.min(1, left / step) : 0;
                    peak = { x: u.x + (u.next.x - u.x) * step, y: u.y + (u.next.y - u.y) * step, height: now };
                    u = start;
                    do { u.gone = true; u = u.next; } while (u !== start);
                    ended = true;
                } else if (least < -1 + 1e-9) {    // folded back on itself: cut the spike off
                    var p = sharp.prev, after = sharp.next;
                    if (Math.pow(sharp.x - p.x, 2) + Math.pow(sharp.y - p.y, 2) < Math.pow(after.x - sharp.x, 2) + Math.pow(after.y - sharp.y, 2)) { p.dx = sharp.dx; p.dy = sharp.dy; }
                    drop(sharp);
                    v = p;
                    changed = true;
                }
            } while (changed);
            if (ended) continue;
            do {
                var q = u.prev, share = 1 + q.dx * u.dx + q.dy * u.dy;
                u.wx = -(q.dy + u.dy) / share;
                u.wy = (q.dx + u.dx) / share;
                u.inward = q.dx * u.dy - q.dy * u.dx < -1e-12;
                live.push(u);
                u = u.next;
            } while (u !== start);
        }
        nodes = live;
    }
    tidy();
    for (var guard = 0; nodes.length && guard < 1000; guard++) {
        // What happens next: a side shrinks to nothing, or an inward corner meets another side.
        var soon = Infinity, hit = null, side = null, t;
        for (i = 0; i < nodes.length; i++) {
            var v = nodes[i], u = v.next;
            v.length = (u.x - v.x) * v.dx + (u.y - v.y) * v.dy;
            v.grow = (u.wx - v.wx) * v.dx + (u.wy - v.wy) * v.dy;
            if (v.grow < -1e-12) { t = Math.max(0, -v.length / v.grow); if (t < soon) soon = t; }
        }
        for (i = 0; i < nodes.length; i++) {
            var c = nodes[i];
            if (!c.inward) continue;
            for (k = 0; k < nodes.length; k++) {
                var e = nodes[k], rate = c.wy * e.dx - c.wx * e.dy - 1;
                if (rate > -1e-12) continue;
                var away = (c.y - e.y) * e.dx - (c.x - e.x) * e.dy;
                if (away < -tiny || (t = Math.max(0, away) / -rate) >= soon || e === c || e === c.prev) continue;
                var along = (c.x - e.x + (c.wx - e.wx) * t) * e.dx + (c.y - e.y + (c.wy - e.wy) * t) * e.dy;
                if (along < -tiny || along > e.length + e.grow * t + tiny) continue;
                soon = t; hit = c; side = e;
            }
        }
        if (soon === Infinity) break;
        now += soon;
        for (i = 0; i < nodes.length; i++) { nodes[i].x += nodes[i].wx * soon; nodes[i].y += nodes[i].wy * soon; }
        if (hit) {
            // The corner cuts the side in two, which splits the outline (or joins a hole to it).
            var twin = { x: hit.x, y: hit.y, dx: hit.dx, dy: hit.dy, next: hit.next, prev: side }, end = side.next;
            hit.next.prev = twin;
            hit.dx = side.dx; hit.dy = side.dy;
            hit.next = end;
            end.prev = hit;
            side.next = twin;
            nodes.push(twin);
        }
        tidy();
    }
    return peak;
}

/**
 * Simplifies an outline: leaves out points that are within a set distance of the line joining
 * the points kept on either side (the Douglas-Peucker method).
 *
 * @param {Point[]} ring - the outline
 * @param {number} tolerance - the distance
 * @returns {Point[]} the simplified outline
 */
function simplifyRing(ring, tolerance) {
    var n = ring.length, far = 0, farD = -1, i, d, keep = [], out = [];
    for (i = 1; i < n; i++) {
        d = Math.pow(ring[i][0] - ring[0][0], 2) + Math.pow(ring[i][1] - ring[0][1], 2);
        if (d > farD) { farD = d; far = i; }
    }
    keep[0] = keep[far] = true;
    var spans = [[0, far], [far, n]];
    while (spans.length) {
        var s = spans.pop(), a = ring[s[0]], b = ring[s[1] % n], best = -1, at = -1;
        for (i = s[0] + 1; i < s[1]; i++) {
            d = segDistSq(ring[i][0], ring[i][1], a, b);
            if (d > best) { best = d; at = i; }
        }
        if (at >= 0 && best > tolerance * tolerance) { keep[at] = true; spans.push([s[0], at], [at, s[1]]); }
    }
    for (i = 0; i < n; i++) if (keep[i]) out.push(ring[i]);
    return out;
}

// ============================================================================
// Constrained Delaunay triangulation algorithm
// ============================================================================

/**
 * Finds a shape's triangulation point: the center of the largest triangle in its constrained
 * Delaunay triangulation. If that is too close to the shape's edge (see
 * selective_min_clearance), the next largest with enough room is used, or failing that the
 * pole of inaccessibility.
 *
 * @param {Rings} rings - the shape's outlines
 * @param {Pole} pole - the shape's pole of inaccessibility
 * @returns {Pole} the point, with replaced = true if it isn't in the largest triangle
 */
function trianglePoint(rings, pole) {
    var tris = shapeTriangles(rings), used = labeledRings(rings);
    tris.sort(function (a, b) { return b.area - a.area; });
    for (var i = 0; i < tris.length; i++) {
        var d = pointToPolygonDist(tris[i].x, tris[i].y, used);
        if (d > 0 && d >= selective_min_clearance * pole.distance) {
            var point = { x: tris[i].x, y: tris[i].y, distance: d };
            if (i) point.replaced = true;
            return point;
        }
    }
    pole.replaced = true;
    return pole;
}

/**
 * Divides a shape into triangles that use only its own corners and never cross its outline,
 * and are otherwise as close to even-sided as possible (a constrained Delaunay triangulation).
 * If the shape has several polygons, only the largest is used.
 *
 * @param {Rings} rings - the shape's outlines
 * @returns {Object[]} the triangles inside the shape as { x, y, area }: the center and area of each
 */
function shapeTriangles(rings) {
    var poly = splitPolygons(rings)[0], pts = [], sides = [], i, k, out = [];
    if (!poly || !(poly.area > 0)) return out;
    var size = Math.sqrt(poly.area), x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (k = 0; k < poly.rings.length; k++) {
        var ring = orientRing(poly.rings[k], k > 0), first = pts.length, last = null;
        for (i = 0; i < ring.length; i++) {
            var x = ring[i][0], y = ring[i][1];
            // Points almost on top of each other count as one: rounding can leave an outline's
            // last point just past its first, which would make the outline cross itself.
            if ((last && Math.abs(last[0] - x) + Math.abs(last[1] - y) < size * 1e-4) ||
                (i && i === ring.length - 1 && Math.abs(ring[0][0] - x) + Math.abs(ring[0][1] - y) < size * 1e-4)) continue;
            last = ring[i];
            // Nudged very slightly, as exactly lined-up points make the triangulation ambiguous.
            pts.push({ x: x + size * 1e-7 * Math.sin(pts.length * 12.9898), y: y + size * 1e-7 * Math.sin(pts.length * 78.233) });
            x0 = Math.min(x0, x); x1 = Math.max(x1, x);
            y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        }
        for (i = first; i < pts.length; i++) sides.push([i, i + 1 < pts.length ? i + 1 : first]);
    }
    // Four points well outside, so that every side of the shape has triangles on both sides.
    var w = x1 - x0, h = y1 - y0, near = [], fixed = {};
    pts.push({ x: x0 - w, y: y0 - h * 1.1 }, { x: x1 + w * 1.1, y: y0 - h }, { x: x1 + w, y: y1 + h * 1.2 }, { x: x0 - w * 1.2, y: y1 + h });
    /**
     * Tells which side of a line a point is on.
     *
     * @param {number} a - index of the line's first point
     * @param {number} b - index of its second point
     * @param {number} c - index of the point
     * @returns {number} above 0 if c is on the inner side of a to b, below 0 if on the other
     */
    function turn(a, b, c) {
        return (pts[b].x - pts[a].x) * (pts[c].y - pts[a].y) - (pts[b].y - pts[a].y) * (pts[c].x - pts[a].x);
    }
    /**
     * Swaps the shared side of two triangles for the other diagonal of the four-sided figure
     * they make.
     *
     * @param {number} a - index of one end of the shared side
     * @param {number} b - index of its other end
     * @param {number} c - index of the third point of the triangle on one side
     * @param {number} d - index of the third point of the triangle on the other side
     */
    function flip(a, b, c, d) {
        delete near[a][b];
        delete near[b][a];
        near[a][d] = c; near[d][c] = a; near[c][a] = d;
        near[d][b] = c; near[b][c] = d; near[c][d] = b;
    }
    // near[a][b] is the third point of the triangle on the inner side of the line a to b.
    for (i = 0; i < pts.length; i++) near.push({});
    var tris = delaunayTriangles(pts);
    for (i = 0; i < tris.length; i++) {
        var v = tris[i].v, a = v[0], b = v[1], c = v[2];
        if (turn(a, b, c) < 0) { b = v[2]; c = v[1]; }
        near[a][b] = c; near[b][c] = a; near[c][a] = b;
    }
    // Put in any side of the outline that is missing, by flipping the lines that cross it.
    for (k = 0; k < sides.length; k++) {
        a = sides[k][0]; b = sides[k][1];
        fixed[a + '_' + b] = fixed[b + '_' + a] = true;
        if (near[a][b] !== undefined || near[b][a] !== undefined) continue;
        var crossing = [], p = -1, q = -1, z, d;
        for (var key in near[a]) {
            if (!near[a].hasOwnProperty(key)) continue;
            p = +key; q = near[a][key];
            if (turn(a, b, p) <= 0 && turn(a, b, q) > 0 && turn(p, q, b) <= 0) break;
            p = -1;
        }
        for (i = 0; p >= 0 && i < pts.length; i++) {
            crossing.push([p, q]);
            z = near[q][p];
            if (z === undefined || z === b) break;
            if (turn(a, b, z) > 0) q = z; else p = z;
        }
        for (i = crossing.length * crossing.length * 10 + 50; crossing.length && i > 0; i--) {
            var line = crossing.shift();
            p = line[0]; q = line[1]; c = near[p][q]; d = near[q][p];
            if (c === undefined || d === undefined) continue;
            if (!(turn(c, d, p) * turn(c, d, q) < 0)) { crossing.push(line); continue; }
            flip(p, q, c, d);
            if (c !== a && c !== b && d !== a && d !== b && (turn(a, b, c) > 0) !== (turn(a, b, d) > 0)) crossing.push([c, d]);
        }
    }
    // Even the triangles out again, leaving the outline alone.
    var todo = [];
    for (i = 0; i < pts.length; i++) for (var o in near[i]) if (near[i].hasOwnProperty(o) && i < +o) todo.push([i, +o]);
    for (i = pts.length * 60; todo.length && i > 0; i--) {
        var l = todo.pop();
        p = l[0]; q = l[1]; c = near[p][q]; d = near[q][p];
        if (c === undefined || d === undefined || fixed[p + '_' + q]) continue;
        // Is d inside the circle through p, q and c?
        var D = pts[d], px = pts[p].x - D.x, py = pts[p].y - D.y, qx = pts[q].x - D.x, qy = pts[q].y - D.y, cx = pts[c].x - D.x, cy = pts[c].y - D.y;
        var pl = px * px + py * py, ql = qx * qx + qy * qy, cl = cx * cx + cy * cy;
        if (px * (qy * cl - ql * cy) - py * (qx * cl - ql * cx) + pl * (qx * cy - qy * cx) <= size * size * size * size * 1e-14) continue;
        if (!(turn(c, d, p) * turn(c, d, q) < 0)) continue;
        flip(p, q, c, d);
        todo.push([p, d], [d, q], [q, c], [c, p]);
    }
    // The triangles inside are those that can be reached from the outline without crossing it.
    var seen = {}, open = sides.slice(0);
    while (open.length) {
        var from = open.pop();
        a = from[0]; b = from[1]; c = near[a][b];
        if (c === undefined || seen[a + '_' + b]) continue;
        seen[a + '_' + b] = seen[b + '_' + c] = seen[c + '_' + a] = true;
        out.push({ x: (pts[a].x + pts[b].x + pts[c].x) / 3, y: (pts[a].y + pts[b].y + pts[c].y) / 3, area: turn(a, b, c) / 2 });
        if (!fixed[b + '_' + c]) open.push([c, b]);
        if (!fixed[c + '_' + a]) open.push([a, c]);
    }
    return out;
}

// ============================================================================
// Common / Shared algorithm methods and functions
// ============================================================================

// Types used in the function comments.

/**
 * One position, as [x, y].
 *
 * @typedef {number[]} Point
 */

/**
 * One closed outline. A ring inside another ring is a hole.
 *
 * @typedef {Point[]} Ring
 */

/**
 * All the outlines of a shape.
 *
 * @typedef {Ring[]} Rings
 */

/**
 * A straight line, as [x1, y1, x2, y2]. A leader starts at its label's end.
 *
 * @typedef {number[]} Segment
 */

/**
 * An SVG transform, as [a, b, c, d, e, f].
 *
 * @typedef {number[]} Matrix
 */

/**
 * Bounds in an Illustrator document, as [left, top, right, bottom] in points.
 *
 * @typedef {number[]} Bounds
 */

/**
 * A label point: where a shape's label starts. It is inside the shape, except that the midpoint
 * method can put it outside.
 *
 * @typedef {Object} Pole
 * @property {number} x - x
 * @property {number} y - y
 * @property {number} distance - distance to the nearest edge; negative if outside the shape
 * @property {boolean} [replaced] - true if the method's first choice was outside the shape or
 *   too close to its edge (or, for Weighted, its line was), so another point was used
 */

/**
 * A square being searched by polylabel.
 *
 * @typedef {Object} Cell
 * @property {number} x - center x
 * @property {number} y - center y
 * @property {number} h - half its size
 * @property {number} d - signed distance from its center to the shape's edge
 * @property {number} max - best distance any point in it could have
 * @property {number} [near] - index of the edge nearest its center
 */

/**
 * One path of the source SVG.
 *
 * @typedef {Object} Shape
 * @property {string|null} attr - its label text (Name Attribute)
 * @property {string|null} geoid - its GEOID, or null for a range
 * @property {string} group - id of the group it is in, or ''
 * @property {Rings} rings - its outlines in SVG units
 * @property {Object} [poleMemo] - its label point, once found (see shapePole)
 * @property {Object} [roomMemo] - its room, once found (see shapeRoom)
 */

/**
 * The SVG's paths, sorted into map and hidden.
 *
 * @typedef {Object} SplitShapes
 * @property {Shape[]} map - the paths shown on the map
 * @property {Shape[]} hidden - the hidden full set of districts
 * @property {string|null} rangeGroupId - id of the map group in a combined SVG
 * @property {string|null} hiddenGroupId - id of the hidden group
 */

/**
 * The selected district and where it was found.
 *
 * @typedef {Object} SelectedInfo
 * @property {Shape} shape - its shape
 * @property {boolean} fromHidden - true if it is only in the hidden group
 * @property {Shape|null} [range] - the range that contains it
 * @property {number|null} [number] - its district number
 */

/**
 * One entry of the setup screen's district list.
 *
 * @typedef {Object} Choice
 * @property {string|null} value - the GEOID, or null for the whole state
 * @property {string} [statefp] - the state's FIPS code (first entry only)
 * @property {string} [text] - the text shown
 */

/**
 * The size of a label's box.
 *
 * @typedef {Object} Size
 * @property {number} w - width
 * @property {number} h - height
 */

/**
 * A box, by its center and half sizes.
 *
 * @typedef {Object} Box
 * @property {number} x - center x
 * @property {number} y - center y
 * @property {number} hw - half its width
 * @property {number} hh - half its height
 */

/**
 * The box around one line of text, in SVG units.
 *
 * @typedef {Object} TextRect
 * @property {number} x0 - left
 * @property {number} y0 - top
 * @property {number} x1 - right
 * @property {number} y1 - bottom
 */

/**
 * One way of wrapping a label.
 *
 * @typedef {Object} LabelVersion
 * @property {number} w - width
 * @property {number} h - height
 * @property {number} lines - how many lines
 * @property {string[]} text - the lines
 */

/**
 * A label to place, in SVG units.
 *
 * @typedef {Object} LabelItem
 * @property {number} x - label point x
 * @property {number} y - label point y
 * @property {number} w - width
 * @property {number} h - height
 * @property {Rings} rings - its shape's outlines
 * @property {number} area - its shape's area
 * @property {boolean} fixed - true for the selected label, which is placed first
 * @property {boolean} callout - true if its district is shown only as a dot
 * @property {LabelVersion[]|null} alts - its wrappings, fewest lines first
 * @property {number} alt - index of the wrapping in use
 * @property {number[]} [bounds] - its shape's bounds, once worked out
 * @property {Array} [spots] - possible spots on its shape, once worked out
 * @property {Object} [firstPick] - the selected label's spot, once worked out
 * @property {boolean} [away] - true for a range label that goes outside its range
 * @property {number} [awayAlt] - index of the wrapping to use there
 * @property {number} [minScale] - with MyCD: the smallest size it may take, as a share of full size
 */

/**
 * Where a label goes.
 *
 * @typedef {Object} Placement
 * @property {number} x - center x
 * @property {number} y - center y
 * @property {string} where - 'pole' (on its label point), 'inside' (wholly inside its shape),
 *   'boundary' (only its center inside), 'outside' or 'unresolved' (no clear spot). With
 *   MyCD also 'hidden'. The selected label can be 'beside' its dot or, with MyCD, its district
 * @property {Segment|null} leader - its leader line
 * @property {number} [scale] - size to use, 1 = full size
 * @property {number} [alt] - index of the wrapping to use
 * @property {boolean} [crossing] - true if its leader crosses another label
 * @property {boolean} [blank] - true if it covers no district
 * @property {boolean} [away] - true for a range label placed outside its range
 * @property {boolean} [aimed] - true if the leader's start was chosen to run through a gap
 * @property {number} [cost] - how that spot was rated; lower is better
 */

/**
 * Options for resolveLabels, with lengths in SVG units.
 *
 * @typedef {Object} PlacementOptions
 * @property {number} gap - clear space between labels
 * @property {number} maxR - how far to search
 * @property {number} vertical - how many times its length a vertical move counts
 * @property {Box[]|null} obstacles - boxes no label may cover
 * @property {number} shrink - most a label may shrink (0.07 = 7%)
 * @property {number} minLeader - shortest leader allowed
 * @property {boolean} preferBlank - callouts prefer blank areas
 * @property {number} [leaderRoom] - space the selected label's leader tries to keep from other
 *   labels; 0 = take the nearest spot
 * @property {boolean} [besideDot] - put a callout right beside its dot if there is room
 * @property {number} [arrowDepth] - how far inside a range the arrow from its label ends
 * @property {number} [minArrow] - shortest such arrow
 * @property {number} blankReach - how many times further to look for a blank area
 * @property {Object} [bounds] - the area labels must stay inside { minX, minY, maxX, maxY }, so
 *   the margin is blank (see labelArea)
 * @property {number} [minOnDistrict] - for placeWithoutLeaders: the least share of a label that
 *   must be on its own district (0.5 = half)
 * @property {number} [minOnRange] - the same for a range label that has no spot at that share
 * @property {number} [passes=8] - most passes to try
 */

/**
 * A label being created, with its text frame. Only the main properties are listed.
 *
 * @typedef {Object} LabelRecord
 * @property {number} kind - 1 or 2
 * @property {string} key - its parent key
 * @property {Pole} pole - its label point
 * @property {Rings} rings - its shape's outlines
 * @property {number} size - its size as a share of the font size (see labelShare)
 * @property {TextFrame} tf - its text frame
 * @property {Array} versions - its wrappings, as lists of lines
 * @property {Object} exp - its entry in the exported SVG
 */

/**
 * How a map path is drawn.
 *
 * @typedef {Object} PathStyle
 * @property {RGBColor} fill - fill color
 * @property {RGBColor} stroke - border color
 * @property {number} width - border width in points
 */

/**
 * Values for the exported SVG's style block. Colors are CSS colors; sizes are in points.
 *
 * @typedef {Object} CssSettings
 * @property {string} defFill - default fill
 * @property {string} defStroke - default border color
 * @property {number} defWidth - default border width
 * @property {string} selFill - selected fill
 * @property {string} selStroke - selected border color
 * @property {number} selWidth - selected border width
 * @property {boolean} [selInside] - true to keep the selected border inside the district
 * @property {string} defLabel - label 2 color
 * @property {string} selLabel - label 1 color
 * @property {number} fontSize - full label size
 * @property {boolean} bold - true for a bold label 1
 * @property {boolean} [italic] - true for label 1 in italics
 * @property {number} [selScale] - label 1's size, as a multiple of the full label size
 * @property {string} fontFamily - CSS font list
 * @property {number} shrink - most a label may shrink
 * @property {number[]} [sizes] - the other sizes used, as shares of full size
 * @property {string|null} leaderColor - color for every leader, or null to match the labels
 * @property {number|null} leaderWidth - width for every leader, or null to match the borders
 */

/**
 * Everything drawn in the exported SVG. Positions are in SVG units and dot radii in points.
 *
 * @typedef {Object} ExportData
 * @property {Object} box - the map's bounds: { minX, minY, maxX, maxY }
 * @property {Object} [frame] - the area the file shows, in the same form (see marginFrame);
 *   box if left out
 * @property {number} scale - points per SVG unit
 * @property {string} title - the SVG's title
 * @property {CssSettings} css - styling
 * @property {Object[]} paths - districts: { classes, geoid, name, rings }
 * @property {Object[]} labels - labels: { classes, geoid, name, x, y, lines }
 * @property {Object[]} [leaders] - leader lines: { classes, x1, y1, x2, y2 }, and for one with an
 *   arrowhead, arrow: its three corners as [x, y] points
 * @property {Object[]} [markers] - district dots: { classes, geoid, name, x, y, r }
 * @property {Object[]} [dots] - label point dots: { x, y, r }
 */

/**
 * The choices made in the setup screen. Sizes can be 'auto'.
 *
 * @typedef {Object} RunOptions
 * @property {string} svgPath - the source SVG
 * @property {string} attr - Name Attribute
 * @property {string} geoidAttr - GEOID Attribute
 * @property {string|null} geoid - selected GEOID, or null for the whole state
 * @property {string} statefp - the state's FIPS code
 * @property {boolean} automate - true to run every entry
 * @property {string} outputFolder - output folder, or ''
 * @property {Choice[]} choices - the district list
 * @property {string} pointMethod - how label points are found: the id of an entry in
 *   LABEL_POINT_METHODS
 * @property {number} pointWeight - Weighted: how far from the medial axis point to the pole, 0 to 100
 * @property {boolean} style - color the map paths
 * @property {RegExp} re1 - label 1 regex
 * @property {RegExp} re2 - label 2 regex
 * @property {boolean} trimZeros1 - trim zeros in label 1
 * @property {boolean} trimZeros2 - trim zeros in label 2
 * @property {boolean} wrap - let label 1 wrap
 * @property {number|string} fontSize - label size in points
 * @property {number|string} precision - polylabel precision in points
 * @property {boolean} dot - draw a dot at every label point
 * @property {number|string} dotSize - that dot's diameter in points
 * @property {boolean} exportSvg - save the SVG
 * @property {boolean} exportPng - save the PNG
 * @property {number} fontScale - what the label font size is multiplied by: 1, or
 *   mycd_font_scale with MyCD ticked
 * @property {boolean} hideLabels - with MyCD ticked: no leader lines, and labels without a
 *   clear spot on their own district are hidden
 * @property {Object|null} canvas - with MyCD ticked, the shape { width, height } the exported
 *   files are expanded to; otherwise null
 * @property {number} pngMaxWidth - the PNG's maximum width in pixels
 * @property {number} pngMaxHeight - the PNG's maximum height in pixels
 * @property {boolean} [automated] - set by the driver: no dialogs or alerts
 * @property {boolean} [restoreOnly] - set by the driver after a batch: put the original art
 *   back, remove everything the script added, and stop
 * @property {Object} [cache] - set by the driver: { shapes }, the parsed SVG shared by a batch
 */

/**
 * The result of a W3C contrast check (see checkContrast).
 *
 * @typedef {Object} ContrastCheck
 * @property {number} total - labels checked
 * @property {number} failed - labels below 4.5:1
 * @property {number|null} lowest - the lowest ratio, or null with no labels
 * @property {Object[]} groups - labels with the same text color and background, lowest ratio
 *   first: { ratio, color, on, names }
 */

/**
 * What an automated run reports to the driver. *
 * @typedef {Object} RunResult
 * @property {string[]} problems - anything that went wrong
 * @property {string} summary - the full summary
 * @property {string} line - a one-line summary
 * @property {ContrastCheck} [contrast] - the map's W3C contrast check
 */

/**
 * Finds a shape's label point with the chosen method, using only its largest polygon when
 * prefer_largest_polygon is on. Each method has its own section above. The midpoint method uses
 * the geographic midpoint as it is, even if it is outside the shape.
 *
 * @param {Rings} rings - the shape's outlines
 * @param {number} precision - see polylabel
 * @param {string} [method='pole'] - 'pole', 'selective', 'hybrid', 'weighted', 'midpoint',
 *   'medial', 'skeleton' or 'triangles'
 * @param {number} [weight] - weighted only: how far along the line, 0 to 100 percent
 * @returns {Pole} the label point, with replaced = true if the method's first choice
 *   was unsuitable, so another point was used
 */
function labelPole(rings, precision, method, weight) {
    if (method === 'midpoint') return shapeMidpoint(rings) || labelPole(rings, precision);
    var pole = polylabel(labeledRings(rings), precision);
    if (method === 'selective') return selectivePoint(rings, pole);
    if (method === 'hybrid') return hybridPoint(rings, pole);
    if (method === 'weighted') return weightedPoint(rings, pole, weight);
    if (method === 'medial') return medialPoint(rings, pole);
    if (method === 'skeleton') return skeletonPoint(rings, pole);
    if (method === 'triangles') return trianglePoint(rings, pole);
    return pole;
}

/**
 * Finds a shape's label point once and remembers it, so an automated batch doesn't search
 * again.
 *
 * @param {Shape} shape - the shape that keeps the result
 * @param {Rings} rings - the outlines to use
 * @param {number} precision - see polylabel
 * @param {string} [method='pole'] - 'pole', 'selective', 'hybrid', 'weighted', 'midpoint',
 *   'medial', 'skeleton' or 'triangles'
 * @param {number} [weight] - weighted only: how far along the line, 0 to 100 percent
 * @returns {Pole} the label point
 */
function shapePole(shape, rings, precision, method, weight) {
    var m = shape.poleMemo;
    if (m && m.rings === rings && m.method === method && m.weight === weight && Math.abs(m.precision / precision - 1) < 1e-6) return m.pole;
    var pole = labelPole(rings, precision, method, weight);
    shape.poleMemo = { rings: rings, precision: precision, method: method, weight: weight, pole: pole };
    return pole;
}

/**
 * Finds how much room a shape has at its widest spot: the distance from its pole of
 * inaccessibility to the nearest edge. Remembered like its label point.
 *
 * @param {Shape} shape - the shape that keeps the result
 * @param {Rings} rings - the outlines to use
 * @param {number} precision - see polylabel
 * @returns {number} the distance, in the rings' units
 */
function shapeRoom(shape, rings, precision) {
    var m = shape.roomMemo;
    if (m && m.rings === rings && Math.abs(m.precision / precision - 1) < 1e-6) return m.room;
    var room = polylabel(labeledRings(rings), precision).distance;
    shape.roomMemo = { rings: rings, precision: precision, room: room };
    return room;
}

/**
 * Tells whether a point is inside its shape and far enough from its edges to be a label point:
 * at least selective_min_clearance times as far as the pole of inaccessibility is.
 *
 * @param {Pole|null} point - the point, if there is one
 * @param {Pole} pole - the shape's pole of inaccessibility
 * @returns {boolean} true if the point is suitable
 */
function farEnough(point, pole) {
    return !!point && point.distance > 0 && point.distance >= selective_min_clearance * pole.distance;
}

/**
 * Gets the part of a shape that its label point is worked out from: the largest polygon when
 * prefer_largest_polygon is on, otherwise the whole shape.
 *
 * @param {Rings} rings - the shape's outlines
 * @returns {Rings} the outlines to use
 */
function labeledRings(rings) {
    if (prefer_largest_polygon) {
        var polys = splitPolygons(rings);
        if (polys.length > 1) return polys[0].rings;
    }
    return rings;
}

/**
 * Splits a shape into separate polygons, each with its own holes.
 *
 * Split a shape's rings into polygons: each outer ring (inside an even number of
 * the shape's other rings) with its holes (rings directly inside it). Returns
 * [{rings: [outer, hole, ...], area}] largest first.
 *
 * @param {Rings} rings - the shape's outlines
 * @returns {Object[]} the polygons as { rings, area }, largest first
 */
function splitPolygons(rings) {
    var n = rings.length, depth = [], area = [], k, m;
    for (k = 0; k < n; k++) {
        var r = rings[k], s = 0;
        for (var i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]);
        area.push(Math.abs(s) / 2);
        var d = 0;
        if (r.length) for (m = 0; m < n; m++) if (m !== k && ringContains(rings[m], r[0][0], r[0][1])) d++;
        depth.push(d);
    }
    var polys = [], owner = [];
    for (k = 0; k < n; k++) if (depth[k] % 2 === 0) { owner[k] = polys.length; polys.push({ rings: [rings[k]], area: area[k] }); }
    for (k = 0; k < n; k++) {
        if (depth[k] % 2 === 0 || !rings[k].length) continue;
        // a hole belongs to the smallest outer ring that holds it
        var best = -1;
        for (m = 0; m < n; m++) if (depth[m] % 2 === 0 && ringContains(rings[m], rings[k][0][0], rings[k][0][1]) &&
            (best < 0 || area[m] < area[best])) best = m;
        if (best >= 0) { polys[owner[best]].rings.push(rings[k]); polys[owner[best]].area -= area[k]; }
    }
    polys.sort(function (a, b) { return b.area - a.area; });
    return polys;
}

/**
 * Adds up a shape's area, with holes subtracted.
 *
 * @param {Rings} rings - the shape's outlines
 * @returns {number} the area
 */
function ringsArea(rings) {
    var total = 0, outer = -1, outerArea = 0;
    for (var k = 0; k < rings.length; k++) {
        var r = rings[k], s = 0;
        for (var i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]);
        s = Math.abs(s) / 2;
        // A ring inside another ring of the shape is a hole.
        var hole = false;
        for (var m = 0; m < rings.length && !hole; m++) if (m !== k && r.length && ringContains(rings[m], r[0][0], r[0][1])) hole = true;
        total += hole ? -s : s;
    }
    return Math.abs(total);
}

/**
 * Tests whether a point is inside a single ring.
 *
 * @param {Ring} ring - an array of [x, y] points
 * @param {number} x - point x
 * @param {number} y - point y
 * @returns {boolean} true if inside
 */
function ringContains(ring, x, y) {
    var inside = false;
    for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        var a = ring[i], b = ring[j];
        if ((a[1] > y) !== (b[1] > y) && (x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0])) inside = !inside;
    }
    return inside;
}

/**
 * Tests whether a point is inside a shape, allowing for holes.
 *
 * Is the point inside the rings (even-odd)? Much quicker than the distance.
 *
 * @param {number} x - point x
 * @param {number} y - point y
 * @param {Rings} rings - the shape's outlines
 * @returns {boolean} true if inside
 */
function insideRings(x, y, rings) {
    var inside = false;
    for (var k = 0; k < rings.length; k++) if (ringContains(rings[k], x, y)) inside = !inside;
    return inside;
}

/**
 * Turns an outline, if needed, so that the inside of its polygon is always on the same side.
 *
 * @param {Point[]} ring - the outline
 * @param {boolean} hole - true if it is a hole
 * @returns {Point[]} the outline, or a reversed copy
 */
function orientRing(ring, hole) {
    var area = 0;
    for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) area += (ring[j][0] - ring[0][0]) * (ring[i][1] - ring[0][1]) - (ring[i][0] - ring[0][0]) * (ring[j][1] - ring[0][1]);
    return (area > 0) === !hole ? ring : ring.slice(0).reverse();
}

/**
 * Signed distance from a point to a shape's nearest edge: positive inside, negative outside.
 *
 * @param {number} x - point x
 * @param {number} y - point y
 * @param {Rings} rings - the shape's outlines
 * @returns {number} signed distance
 */
function pointToPolygonDist(x, y, rings) {
    var inside = false, minDistSq = Infinity;
    for (var k = 0; k < rings.length; k++) {
        var ring = rings[k], len = ring.length;
        for (var i = 0, j = len - 1; i < len; j = i++) {
            var a = ring[i], b = ring[j];
            if ((a[1] > y) !== (b[1] > y) &&
                (x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0])) inside = !inside;
            var dsq = segDistSq(x, y, a, b);
            if (dsq < minDistSq) minDistSq = dsq;
        }
    }
    return minDistSq === 0 ? 0 : (inside ? 1 : -1) * Math.sqrt(minDistSq);
}

/**
 * Squared distance from a point to a line segment.
 *
 * @param {number} px - point x
 * @param {number} py - point y
 * @param {Point} a - segment start [x, y]
 * @param {Point} b - segment end [x, y]
 * @returns {number} squared distance
 */
function segDistSq(px, py, a, b) {
    var x = a[0], y = a[1], dx = b[0] - x, dy = b[1] - y;
    if (dx !== 0 || dy !== 0) {
        var t = ((px - x) * dx + (py - y) * dy) / (dx * dx + dy * dy);
        if (t > 1) { x = b[0]; y = b[1]; }
        else if (t > 0) { x += dx * t; y += dy * t; }
    }
    dx = px - x; dy = py - y;
    return dx * dx + dy * dy;
}

/**
 * Joins points into triangles whose surrounding circles hold no other point (a Delaunay
 * triangulation), adding the points from left to right.
 *
 * @param {Object[]} pts - the points, each with x and y
 * @returns {Object[]} the triangles as { v, x, y, r2 }: the indexes of the three points, and the
 *   circle through them (its center and squared radius)
 */
function delaunayTriangles(pts) {
    var n = pts.length, order = [], i, j, k;
    if (n < 3) return [];
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (i = 0; i < n; i++) {
        order.push(i);
        x0 = Math.min(x0, pts[i].x); x1 = Math.max(x1, pts[i].x);
        y0 = Math.min(y0, pts[i].y); y1 = Math.max(y1, pts[i].y);
    }
    order.sort(function (a, b) { return pts[a].x - pts[b].x; });
    // Start with one triangle big enough to hold every point.
    var size = Math.max(x1 - x0, y1 - y0) || 1, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    var all = pts.concat([{ x: cx - 20 * size, y: cy - size }, { x: cx, y: cy + 20 * size }, { x: cx + 20 * size, y: cy - size }]);
    /**
     * Makes a triangle and works out the circle through its corners.
     *
     * @param {number} a - index of the first point
     * @param {number} b - index of the second point
     * @param {number} c - index of the third point
     * @returns {Object|null} the triangle, or null if the points are in a line
     */
    function triangle(a, b, c) {
        var bx = all[b].x - all[a].x, by = all[b].y - all[a].y, dx = all[c].x - all[a].x, dy = all[c].y - all[a].y;
        var d = 2 * (bx * dy - by * dx);
        if (!d) return null;
        var bl = bx * bx + by * by, dl = dx * dx + dy * dy, ux = (dy * bl - by * dl) / d, uy = (bx * dl - dx * bl) / d;
        return { v: [a, b, c], x: all[a].x + ux, y: all[a].y + uy, r2: ux * ux + uy * uy };
    }
    var open = [triangle(n, n + 1, n + 2)], closed = [];
    for (k = 0; k < n; k++) {
        var p = all[order[k]], edges = {}, keep = [];
        for (i = 0; i < open.length; i++) {
            var t = open[i], ex = p.x - t.x, ey = p.y - t.y;
            if (ex > 0 && ex * ex > t.r2) { closed.push(t); continue; }   // no later point can reach it
            if (ex * ex + ey * ey >= t.r2) { keep.push(t); continue; }
            for (j = 0; j < 3; j++) {
                var a = t.v[j], b = t.v[(j + 1) % 3], key = Math.min(a, b) + '_' + Math.max(a, b);
                if (edges[key]) edges[key] = null; else edges[key] = [a, b];
            }
        }
        // The edges around the hole left by the removed triangles each join to the new point.
        for (var e in edges) {
            if (!edges.hasOwnProperty(e) || !edges[e]) continue;
            var made = triangle(edges[e][0], edges[e][1], order[k]);
            if (made) keep.push(made);
        }
        open = keep;
    }
    closed = closed.concat(open);
    var out = [];
    for (i = 0; i < closed.length; i++) if (closed[i].v[0] < n && closed[i].v[1] < n && closed[i].v[2] < n) out.push(closed[i]);
    return out;
}

// ============================================================================
// Reading the SVG
// ============================================================================

/**
 * Walks through the SVG text and calls a function for every <g> and <path> tag, in order.
 *
 * @param {string} svgText - the SVG file's text
 * @param {Function} fn - called as fn(closing, tag, attrs, selfClose)
 */
function scanSvgTags(svgText, fn) {
    var n = svgText.length, pos = 0;
    while (true) {
        var lt = svgText.indexOf('<', pos);
        if (lt < 0) return;
        var q = lt + 1, closing = false;
        if (svgText.charCodeAt(q) === 47) { closing = true; q++; }   // '/'
        var tag = null;
        if (svgText.substr(q, 4) === 'path' && !isNameChar(svgText.charCodeAt(q + 4))) { tag = 'path'; q += 4; }
        else if (svgText.charAt(q) === 'g' && !isNameChar(svgText.charCodeAt(q + 1))) { tag = 'g'; q += 1; }
        if (!tag) { pos = lt + 1; continue; }
        var gt = svgText.indexOf('>', q);
        if (gt < 0) return;
        var selfClose = svgText.charCodeAt(gt - 1) === 47;
        fn(closing, tag, svgText.substring(q, selfClose ? gt - 1 : gt), selfClose);
        pos = gt + 1;
    }
    /**
     * Tests whether a character can be part of a tag name (letters, digits, - _ : .).
     *
     * @param {number} c - character code
     * @returns {boolean} true if it can
     */
    function isNameChar(c) {   // letters, digits, '-', '_', ':', '.'
        return (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 45 || c === 95 || c === 58 || c === 46;
    }
}

/**
 * Reads every <path> in the SVG, with all group transforms applied, so coordinates are in the
 * SVG's viewport space. It uses plain string scanning (indexOf, charCodeAt) instead of regular
 * expressions, because Illustrator's script engine is very slow at running them over long
 * strings such as a path's "d" data.
 *
 * @param {string} svgText - the SVG file's text
 * @param {string} attrName - attribute holding the label text
 * @param {string} idAttrName - attribute holding the GEOID
 * @returns {Shape[]} one shape per path
 */
function readSvgPaths(svgText, attrName, idAttrName) {
    var out = [];
    var stack = [{ m: [1, 0, 0, 1, 0, 0], id: '' }];
    scanSvgTags(svgText, function (closing, tag, attrs, selfClose) {
        var top = stack[stack.length - 1], ctm = top.m;
        if (closing) {
            if (tag === 'g' && stack.length > 1) stack.pop();
            return;
        }
        var own = parseTransform(getAttr(attrs, 'transform'));
        var full = own ? matMul(ctm, own) : ctm;
        if (tag === 'g') {
            if (!selfClose) stack.push({ m: full, id: getAttr(attrs, 'id') || top.id });
            return;
        }
        var d = getAttr(attrs, 'd');
        if (d === null) return;
        var rings = parsePathD(d);
        for (var r = 0; r < rings.length; r++) {
            for (var i = 0; i < rings[r].length; i++) {
                var p = rings[r][i];
                rings[r][i] = [full[0] * p[0] + full[2] * p[1] + full[4],
                               full[1] * p[0] + full[3] * p[1] + full[5]];
            }
        }
        out.push({ attr: getAttr(attrs, attrName),
                   geoid: idAttrName ? getAttr(attrs, idAttrName) : null,
                   group: top.id,
                   rings: rings });
    });
    return out;
}

/**
 * Builds the setup screen's district list: the state's entry first, then every distinct GEOID
 * in numeric order.
 *
 * The choices for the dialog's "Selected district" list, from the SVG's paths:
 * first the STATEFP of the first path (= no district selected), then every
 * distinct GEOID in the file (both groups of a combined SVG, so districts inside
 * a range can be picked), in numeric order, each with its label attribute.
 *   -> [{value: null | '0611', statefp: '06' (first entry only), text: '...'}]
 *
 * @param {string} svgText - the SVG file's text
 * @param {string} attrName - attribute holding the label text
 * @param {string} idAttrName - attribute holding the GEOID
 * @param {string} stateAttrName - attribute holding the state's FIPS code
 * @returns {Choice[]} the list
 */
function geoidChoices(svgText, attrName, idAttrName, stateAttrName) {
    var first = null, seen = {}, list = [];
    scanSvgTags(svgText, function (closing, tag, attrs) {
        if (closing || tag !== 'path') return;
        if (first === null) first = getAttr(attrs, stateAttrName);
        var id = getAttr(attrs, idAttrName);
        if (id === null || id === '' || seen['k' + id]) return;
        seen['k' + id] = true;
        list.push({ value: id, text: id + '  ' + (getAttr(attrs, attrName) || '') });
    });
    list.sort(function (a, b) {
        var na = parseFloat(a.value), nb = parseFloat(b.value);
        return (isNaN(na) || isNaN(nb) || na === nb) ? (a.value < b.value ? -1 : (a.value > b.value ? 1 : 0)) : na - nb;
    });
    // If no path has a STATEFP, use the GEOIDs' common two-digit state prefix.
    if (!first && list.length) first = list[0].value.substr(0, 2);
    list.unshift({ value: null, statefp: first || '', text: (first || '--') + '  Whole state (no district selected)' });
    return list;
}

/**
 * Reads one attribute from the text of a tag, decoding the basic XML entities.
 *
 * The value of attribute `name` in a tag's attribute text, or null. The name must
 * start the text or follow whitespace; spaces around '=' are allowed.
 *
 * @param {string} attrs - the tag's text after its name
 * @param {string} name - attribute name, with any prefix
 * @returns {string|null} the value, or null if the tag doesn't have it
 */
function getAttr(attrs, name) {
    var from = 0, n = attrs.length;
    while (true) {
        var at = attrs.indexOf(name, from);
        if (at < 0) return null;
        from = at + 1;
        if (at > 0 && !isSpace(attrs.charCodeAt(at - 1))) continue;
        var q = at + name.length;
        while (q < n && isSpace(attrs.charCodeAt(q))) q++;
        if (attrs.charAt(q) !== '=') continue;
        q++;
        while (q < n && isSpace(attrs.charCodeAt(q))) q++;
        var quote = attrs.charAt(q);
        if (quote !== '"' && quote !== "'") continue;
        var end = attrs.indexOf(quote, q + 1);
        if (end < 0) return null;
        var v = attrs.substring(q + 1, end);
        if (v.indexOf('&') < 0) return v;
        return v.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
                .replace(/&apos;/g, "'").replace(/&amp;/g, '&');
    }
    /**
     * Tests for a space, tab or line break.
     *
     * @param {number} c - character code
     * @returns {boolean} true if it is white space
     */
    function isSpace(c) { return c === 32 || c === 9 || c === 10 || c === 13; }
}

/**
 * Multiplies two SVG transform matrices; the result applies m2 first, then m1.
 *
 * [a,b,c,d,e,f]: x' = a*x + c*y + e, y' = b*x + d*y + f
 *
 * @param {Matrix} m1 - outer matrix [a, b, c, d, e, f]
 * @param {Matrix} m2 - inner matrix
 * @returns {Matrix} the combined matrix
 */
function matMul(m1, m2) {
    return [m1[0] * m2[0] + m1[2] * m2[1],
            m1[1] * m2[0] + m1[3] * m2[1],
            m1[0] * m2[2] + m1[2] * m2[3],
            m1[1] * m2[2] + m1[3] * m2[3],
            m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
            m1[1] * m2[4] + m1[3] * m2[5] + m1[5]];
}

/**
 * Converts an SVG transform attribute (matrix, translate, scale, rotate, skewX, skewY, in any
 * combination) to one matrix.
 *
 * @param {string|null} s - the attribute's value
 * @returns {Matrix|null} the matrix, or null if there is no transform
 */
function parseTransform(s) {
    if (!s) return null;
    var re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g, m, M = [1, 0, 0, 1, 0, 0];
    while ((m = re.exec(s)) !== null) {
        var n = m[2].replace(/^[\s,]+|[\s,]+$/g, '').split(/[\s,]+/);
        for (var i = 0; i < n.length; i++) n[i] = parseFloat(n[i]);
        var t;
        if (m[1] === 'matrix') t = n;
        else if (m[1] === 'translate') t = [1, 0, 0, 1, n[0], n.length > 1 ? n[1] : 0];
        else if (m[1] === 'scale') t = [n[0], 0, 0, n.length > 1 ? n[1] : n[0], 0, 0];
        else if (m[1] === 'rotate') {
            var a = n[0] * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a);
            t = [cs, sn, -sn, cs, 0, 0];
            if (n.length > 2) t = matMul(matMul([1, 0, 0, 1, n[1], n[2]], t), [1, 0, 0, 1, -n[1], -n[2]]);
        }
        else if (m[1] === 'skewX') t = [1, 0, Math.tan(n[0] * Math.PI / 180), 1, 0, 0];
        else t = [1, Math.tan(n[0] * Math.PI / 180), 0, 1, 0, 0];
        M = matMul(M, t);
    }
    return M;
}

/**
 * Converts path data to rings of points. Curves are reduced to their end points.
 *
 * Path data -> rings. Straight segments are exact; curves and arcs are reduced to
 * their end points (Census boundary files only use straight segments).
 *
 * @param {string} d - the path's "d" attribute
 * @returns {Rings} the rings, each with at least three points
 */
function parsePathD(d) {
    var tok = pathTokens(d);
    var i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, rings = [], ring = null;
    var ARGS = { C: 6, S: 4, Q: 4, T: 2, A: 7 };
    /**
     * Tests whether a token is a command letter rather than a number.
     *
     * @param {string|number} t - a token
     * @returns {boolean} true for a command letter
     */
    function isCmd(t) { return typeof t === 'string'; }
    /**
     * Takes the next token, which should be a number.
     *
     * @returns {number} the token
     */
    function num() { return tok[i++]; }
    /**
     * Adds a point to the current ring, starting a new ring if none is open.
     *
     * @param {number} nx - point x
     * @param {number} ny - point y
     */
    function lineTo(nx, ny) {
        if (!ring) ring = [[sx, sy]];
        x = nx; y = ny; ring.push([x, y]);
    }
    /**
     * Finishes the current ring and keeps it if it has at least three points.
     */
    function closeRing() {
        if (ring && ring.length >= 3) rings.push(ring);
        ring = null;
    }
    while (i < tok.length) {
        var start = i;
        if (isCmd(tok[i])) cmd = tok[i++];
        var rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase(), a, b;
        if (C === 'Z') {
            closeRing(); x = sx; y = sy;
        } else if (i < tok.length && !isCmd(tok[i])) {
            if (C === 'M') {
                a = num(); b = num();
                closeRing();
                x = rel ? x + a : a; y = rel ? y + b : b;
                sx = x; sy = y; ring = [[x, y]];
                cmd = rel ? 'l' : 'L';
            } else if (C === 'L') {
                a = num(); b = num();
                lineTo(rel ? x + a : a, rel ? y + b : b);
            } else if (C === 'H') {
                a = num(); lineTo(rel ? x + a : a, y);
            } else if (C === 'V') {
                a = num(); lineTo(x, rel ? y + a : a);
            } else if (ARGS[C]) {
                i += ARGS[C] - 2; a = num(); b = num();
                lineTo(rel ? x + a : a, rel ? y + b : b);
            }
        }
        if (i === start || isNaN(x) || isNaN(y)) i = start + 1; // never stall on bad data
    }
    closeRing();
    return rings;
}

/**
 * Splits path data into command letters and numbers.
 *
 * Path data -> tokens: command letters as strings, numbers as numbers. Numbers
 * follow the SVG grammar: [+-] digits [. digits] [e [+-] digits], or [+-] . digits
 * ("1.5.5" is 1.5 then .5; "1-2" is 1 then -2).
 *
 * @param {string} d - the path's "d" attribute
 * @returns {Array.<(string|number)>} command letters as strings, numbers as numbers
 */
function pathTokens(d) {
    var out = [], n = d.length, i = 0;
    while (i < n) {
        var c = d.charCodeAt(i);
        if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122)) {
            var ch = d.charAt(i);
            if ('MmLlHhVvZzCcSsQqTtAa'.indexOf(ch) >= 0 && ch !== 'e' && ch !== 'E') out.push(ch);
            i++;
            continue;
        }
        var s = i;
        if (c === 43 || c === 45) { i++; c = d.charCodeAt(i); }          // sign
        var intDigits = 0, fracDigits = 0;
        while (c >= 48 && c <= 57) { i++; intDigits++; c = d.charCodeAt(i); }
        if (c === 46) {                                                    // '.'
            var dot = i; i++; c = d.charCodeAt(i);
            while (c >= 48 && c <= 57) { i++; fracDigits++; c = d.charCodeAt(i); }
            if (!intDigits && !fracDigits) { i = dot + 1; continue; }     // a lone '.'
        }
        if (!intDigits && !fracDigits) { i = s + 1; continue; }            // not a number
        if (c === 101 || c === 69) {                                       // exponent
            var e = i + 1, ce = d.charCodeAt(e);
            if (ce === 43 || ce === 45) { e++; ce = d.charCodeAt(e); }
            if (ce >= 48 && ce <= 57) {
                while (ce >= 48 && ce <= 57) { e++; ce = d.charCodeAt(e); }
                i = e;
            }
        }
        out.push(parseFloat(d.substring(s, i)));
    }
    return out;
}

/**
 * Separates the map's paths from the hidden full set of districts, using the group whose id
 * ends with the range suffix. Without such a group, every path is the map.
 *
 * Splits the SVG's paths. A "combined" file has a group whose id ends with
 * rangeSuffix: that group is the map. Its other paths (the full set of districts,
 * hidden in Illustrator) only supply a selected district that sits inside a range.
 * Any other file: every path is the map.
 *
 * @param {Shape[]} shapes - from readSvgPaths
 * @param {string} rangeSuffix - ending of the map group's id
 * @returns {SplitShapes} the two sets of paths
 */
function splitShapes(shapes, rangeSuffix) {
    var rangeId = null, i;
    var re = new RegExp(rangeSuffix.replace(/([.*+?^${}()|\[\]\\])/g, '\\$1') + '$');
    for (i = 0; i < shapes.length && rangeId === null; i++) if (re.test(shapes[i].group)) rangeId = shapes[i].group;
    if (rangeId === null) return { map: shapes, hidden: [], rangeGroupId: null, hiddenGroupId: null };
    var map = [], hidden = [], hiddenId = null;
    for (i = 0; i < shapes.length; i++) {
        if (shapes[i].group === rangeId) map.push(shapes[i]);
        else { hidden.push(shapes[i]); if (hiddenId === null) hiddenId = shapes[i].group; }
    }
    return { map: map, hidden: hidden, rangeGroupId: rangeId, hiddenGroupId: hiddenId };
}

/**
 * Finds the selected district on the map or, failing that, in the hidden group together with
 * the range that contains it.
 *
 * The selected district's shape and where it came from.
 *   {shape, fromHidden: false}  it is on the map
 *   {shape, fromHidden: true, range: <range shape it falls in or null>}
 *   null                        not in the file
 *
 * @param {SplitShapes} split - from splitShapes
 * @param {string} geoid - the selected GEOID
 * @returns {SelectedInfo|null} the district, or null if it isn't in the file
 */
function findSelected(split, geoid) {
    var i;
    for (i = 0; i < split.map.length; i++) if (split.map[i].geoid === geoid) return { shape: split.map[i], fromHidden: false };
    for (i = 0; i < split.hidden.length; i++) {
        if (split.hidden[i].geoid !== geoid) continue;
        var n = districtNumber(geoid), range = null;
        for (var j = 0; j < split.map.length && n !== null; j++) {
            if (split.map[j].geoid === null && rangeContains(split.map[j].attr, n)) { range = split.map[j]; break; }
        }
        return { shape: split.hidden[i], fromHidden: true, range: range, number: n };
    }
    return null;
}

/**
 * Finds the SVG shape that a document path came from, by comparing bounds.
 *
 * @param {Bounds} gb - the path's bounds [left, top, right, bottom]
 * @param {Bounds[]} shapeBounds - every shape's bounds in document points
 * @param {number} tol - largest difference allowed on any side
 * @returns {number} the shape's index, or -1
 */
function matchShape(gb, shapeBounds, tol) {
    var best = -1, bestErr = Infinity;
    for (var i = 0; i < shapeBounds.length; i++) {
        var b = shapeBounds[i], worst = 0;
        for (var k = 0; k < 4; k++) worst = Math.max(worst, Math.abs(b[k] - gb[k]));
        if (worst <= tol && worst < bestErr) { bestErr = worst; best = i; }
    }
    return best;
}

// ============================================================================
// Label text
// ============================================================================

/**
 * Removes leading zeros ("07" becomes "7"); a value of only zeros becomes "0".
 *
 * @param {string} s - the digits
 * @returns {string} the trimmed text
 */
function trimZeros(s) {
    s = s.replace(/^0+/, '');
    return s === '' ? '0' : s;
}

/**
 * Makes label 2, the text for an unselected district, from the part of the name its regex
 * matches.
 *
 * @param {string|null} value - the path's name attribute
 * @param {RegExp} re - the label 2 regex
 * @param {boolean} trim - remove leading zeros
 * @returns {string|null} the label, or null if nothing matched
 */
function labelFrom(value, re, trim) {
    if (value === null) return null;
    var m = re.exec(value);
    if (!m) return null;
    return trim ? trimZeros(m[0]) : m[0];
}

/**
 * Makes label 1, the selected district's text, in two parts so it can wrap.
 *
 * Label 1: {first: group 1, second: group 2} ("District", "7"), group 2 optionally
 * without leading zeros. A regex with fewer than two groups gives {first: match}.
 *
 * @param {string|null} value - the path's name attribute
 * @param {RegExp} re - the label 1 regex
 * @param {boolean} trim - remove leading zeros from the second part
 * @returns {Object|null} { first, second }, or null if nothing matched
 */
function label1From(value, re, trim) {
    if (value === null) return null;
    var m = re.exec(value);
    if (!m) return null;
    if (m.length < 3 || !m[1] || !m[2]) return { first: m[0], second: '' };
    return { first: m[1], second: trim ? trimZeros(m[2]) : m[2] };
}

/**
 * Makes a range's label: its whole value, optionally with one district number taken out.
 *
 * Range shape (no GEOID): the whole value, trimmed, e.g. "28-39, 41-47".
 * With exclude (a district number in the range), that number is taken out:
 * "28-39, 41-47" without 42 -> "28-39, 41, 43-47".
 *
 * @param {string|null} value - the path's name attribute
 * @param {number|null} [exclude] - district number to leave out, or null
 * @returns {string|null} the label, or null if nothing is left
 */
function rangeLabel(value, exclude) {
    if (value === null) return null;
    var s = value.replace(/^\s+|\s+$/g, '');
    if (s === '') return null;
    if (exclude === undefined || exclude === null) return s;
    var nums = parseRange(s);
    if (!nums) return s;
    var kept = [], found = false;
    for (var i = 0; i < nums.length; i++) {
        if (nums[i] === exclude) found = true; else kept.push(nums[i]);
    }
    if (!found) return s;
    return kept.length ? formatRange(kept) : null;
}

/**
 * Expands range text such as "28-39, 41-47" to its district numbers, sorted and without
 * duplicates.
 *
 * @param {string} s - the range text
 * @returns {number[]|null} the numbers, or null if the text isn't a list of numbers and ranges
 */
function parseRange(s) {
    var parts = String(s).split(','), nums = [], i, n;
    for (i = 0; i < parts.length; i++) {
        var p = parts[i].replace(/^\s+|\s+$/g, ''), m;
        if ((m = /^(\d+)\s*-\s*(\d+)$/.exec(p))) {
            var a = parseInt(m[1], 10), b = parseInt(m[2], 10);
            if (b < a || b - a > 1000) return null;
            for (n = a; n <= b; n++) nums.push(n);
        } else if (/^\d+$/.test(p)) {
            nums.push(parseInt(p, 10));
        } else {
            return null;
        }
    }
    nums.sort(function (x, y) { return x - y; });
    var out = [];
    for (i = 0; i < nums.length; i++) if (i === 0 || nums[i] !== nums[i - 1]) out.push(nums[i]);
    return out.length ? out : null;
}

/**
 * Turns sorted numbers back into range text such as "28-39, 41, 43-47".
 *
 * @param {number[]} nums - sorted district numbers
 * @returns {string} the range text
 */
function formatRange(nums) {
    var out = [], start = nums[0], prev = nums[0];
    for (var i = 1; i <= nums.length; i++) {
        if (i < nums.length && nums[i] === prev + 1) { prev = nums[i]; continue; }
        out.push(prev > start ? start + '-' + prev : String(start));
        if (i < nums.length) { start = prev = nums[i]; }
    }
    return out.join(', ');
}

/**
 * Splits a range label at its commas into lines of balanced length.
 *
 * A range label split at its commas into k lines of balanced length (the longest
 * line as short as possible). Commas stay at line ends:
 * "28-39, 41-45, 47", k = 2 -> ["28-39,", "41-45, 47"]. null if it has < k parts.
 *
 * @param {string} text - the range label
 * @param {number} k - how many lines to make
 * @returns {string[]|null} the lines, or null if the label has too few parts
 */
function rangeLines(text, k) {
    var parts = String(text).split(/\s*,\s*/), n = parts.length, i, j, m;
    if (k <= 1) return [String(text)];
    if (n < k) return null;
    /**
     * Length in characters of a line holding parts a to b - 1, with its separators.
     *
     * @param {number} a - first part
     * @param {number} b - the part after the last
     * @returns {number} the length
     */
    function len(a, b) {
        var t = 0;
        for (var q = a; q < b; q++) t += parts[q].length + (q > a ? 2 : 0);
        return t + (b < n ? 1 : 0);
    }
    var best = [], cut = [];
    for (m = 0; m <= k; m++) { best.push([]); cut.push([]); }
    best[0][0] = 0;
    for (j = 1; j <= n; j++) best[0][j] = Infinity;
    for (m = 1; m <= k; m++) {
        for (j = 0; j <= n; j++) {
            best[m][j] = Infinity;
            for (i = m - 1; i < j; i++) {
                var v = Math.max(best[m - 1][i], len(i, j));
                if (v < best[m][j]) { best[m][j] = v; cut[m][j] = i; }
            }
        }
    }
    var lines = [], end = n;
    for (m = k; m >= 1; m--) {
        var start = cut[m][end];
        lines.unshift(parts.slice(start, end).join(', ') + (end < n ? ',' : ''));
        end = start;
    }
    return lines;
}

/**
 * Tests whether range text includes a district number.
 *
 * @param {string|null} value - the range text
 * @param {number} n - the district number
 * @returns {boolean} true if it does
 */
function rangeContains(value, n) {
    var nums = value === null ? null : parseRange(value.replace(/^\s+|\s+$/g, ''));
    if (!nums) return false;
    for (var i = 0; i < nums.length; i++) if (nums[i] === n) return true;
    return false;
}

/**
 * Gets the district number from a GEOID by skipping the two state digits ("0646" gives 46).
 *
 * @param {string|null} geoid - the GEOID
 * @returns {number|null} the number, or null if there is none
 */
function districtNumber(geoid) {
    if (!geoid || geoid.length < 3) return null;
    var n = parseInt(geoid.substr(2), 10);
    return isNaN(n) ? null : n;
}

// ============================================================================
// Label placement: overlaps and leader lines
// ============================================================================

/**
 * Gives the outlines to place a shape's label in once a district has been copied on top of it.
 * The copied district counts as a hole. Used only when range_selected_as_dot is false.
 *
 * The rings to place shape's label in, once the copied district is drawn on top:
 * if the copied district lies on this shape (its inside point is inside the shape),
 * its rings are added, and the even-odd rule turns them into a hole.
 *
 * @param {Shape} shape - the shape to label
 * @param {Shape|null} copied - the copied district's shape
 * @param {Pole|null} copiedPoint - a point inside the copied district
 * @returns {Rings} the outlines
 */
function placementRings(shape, copied, copiedPoint) {
    if (!copied || shape === copied || !copiedPoint) return shape.rings;
    if (pointToPolygonDist(copiedPoint.x, copiedPoint.y, shape.rings) <= 0) return shape.rings;
    return shape.rings.concat(copied.rings);
}

/**
 * Tests whether a box lies wholly inside a shape.
 *
 * True when the axis-aligned rectangle centered on (cx, cy) lies wholly inside the
 * shape: its center is inside and no edge of the shape crosses or enters it.
 *
 * @param {number} cx - box center x
 * @param {number} cy - box center y
 * @param {number} halfW - half the box's width
 * @param {number} halfH - half its height
 * @param {Rings} rings - the shape's outlines
 * @returns {boolean} true if it fits
 */
function rectFits(cx, cy, halfW, halfH, rings) {
    var dist = pointToPolygonDist(cx, cy, rings);
    if (dist <= 0) return false;
    if (dist * dist >= halfW * halfW + halfH * halfH) return true; // whole box inside the empty circle
    var minX = cx - halfW, maxX = cx + halfW, minY = cy - halfH, maxY = cy + halfH;
    for (var k = 0; k < rings.length; k++) {
        var ring = rings[k];
        for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            if (segHitsRect(ring[j][0], ring[j][1], ring[i][0], ring[i][1], minX, minY, maxX, maxY)) return false;
        }
    }
    return true;
}

/**
 * Finds the point on any of the text's line boxes that is nearest to a point.
 *
 * The point nearest (px, py) on the edges of the text's line boxes
 * ([{x0, y0, x1, y1}], one per line of text): where a leader line starts, so it
 * meets the text itself rather than the label's frame.
 *
 * @param {number} px - point x
 * @param {number} py - point y
 * @param {TextRect[]} rects - one { x0, y0, x1, y1 } per line of text
 * @returns {Point|null} the point, or null without boxes
 */
function nearestOnRects(px, py, rects) {
    var best = null, bestD = Infinity;
    for (var k = 0; k < rects.length; k++) {
        var r = rects[k];
        var x = Math.max(r.x0, Math.min(px, r.x1)), y = Math.max(r.y0, Math.min(py, r.y1));
        var d = (x - px) * (x - px) + (y - py) * (y - py);
        if (d < bestD) { bestD = d; best = [x, y]; }
    }
    return best;
}

/**
 * Tests whether a line crosses any label except its own.
 *
 * @param {Segment} seg - the line
 * @param {Box[]} boxes - every label's box
 * @param {number} own - index of the line's own label
 * @returns {boolean} true if it does
 */
function crossesBoxes(seg, boxes, own) {
    for (var k = 0; k < boxes.length; k++) {
        var p = boxes[k];
        if (k !== own && segHitsRect(seg[0], seg[1], seg[2], seg[3], p.x - p.hw, p.y - p.hh, p.x + p.hw, p.y + p.hh)) return true;
    }
    return false;
}
/**
 * Works out the arrowhead for the end of a line, and where the line has to stop to meet it.
 *
 * @param {Segment} seg - the line, [x1, y1, x2, y2], ending at the arrow's tip
 * @param {number} length - the arrowhead's length
 * @returns {Object} { line, points }: the shortened line, and the arrowhead's three corners
 */
function arrowHead(seg, length) {
    var dx = seg[2] - seg[0], dy = seg[3] - seg[1], n = Math.sqrt(dx * dx + dy * dy) || 1;
    dx /= n; dy /= n;
    var bx = seg[2] - dx * length, by = seg[3] - dy * length, half = length * 0.36;
    return { line: [seg[0], seg[1], seg[2] - dx * length * 0.8, seg[3] - dy * length * 0.8],
             points: [[seg[2], seg[3]], [bx - dy * half, by + dx * half], [bx + dy * half, by - dx * half]] };
}
/**
 * Shortens a leader at its text end to leave a small gap.
 *
 * Pull a leader's start back from the text by g (toward its end), leaving a small
 * gap between the text and the line. Lines too short for that keep a third.
 *
 * @param {Segment} seg - [x1, y1, x2, y2], text end first
 * @param {number} g - the gap's length
 * @returns {Segment} the shortened leader
 */
function gapLeader(seg, g) {
    var dx = seg[2] - seg[0], dy = seg[3] - seg[1], len = Math.sqrt(dx * dx + dy * dy);
    if (!len) return seg;
    var t = Math.min(g, len * 2 / 3) / len;
    return [seg[0] + dx * t, seg[1] + dy * t, seg[2], seg[3]];
}

/**
 * Lists the final box of each placed label, at its chosen wrapping and size.
 *
 * @param {LabelItem[]} items - the labels (see resolveLabels)
 * @param {Placement[]} spots - their positions, from resolveLabels
 * @returns {Box[]} the boxes, in the same order
 */
function labelBoxes(items, spots) {
    var r = [];
    for (var k = 0; k < items.length; k++) {
        var it = items[k], s = spots[k], sc = s.scale || 1;
        var v = (it.alts && s.alt !== undefined) ? it.alts[s.alt] : it;
        r.push({ x: s.x, y: s.y, hw: v.w * sc / 2, hh: v.h * sc / 2 });
    }
    return r;
}

/**
 * Tests whether a line crosses any label box except one.
 *
 * @param {Segment} seg - [x1, y1, x2, y2]
 * @param {Box[]} boxes - from labelBoxes
 * @param {number} self - index of the box to ignore
 * @returns {boolean} true if it crosses one
 */
function segHitsLabels(seg, boxes, self) {
    for (var k = 0; k < boxes.length; k++) {
        if (k === self) continue;
        var b = boxes[k];
        if (segHitsRect(seg[0], seg[1], seg[2], seg[3], b.x - b.hw, b.y - b.hh, b.x + b.hw, b.y + b.hh)) return true;
    }
    return false;
}

/**
 * Chooses where on the text a leader starts: as near as possible to its end point, without
 * crossing another label or the label's own other lines.
 *
 * Where a leader to (px, py) starts on the text: the nearest point on any line
 * of text (rects: [{x0, y0, x1, y1}]) whose segment to (px, py) crosses no other
 * label box. Also tries the corners and edge midpoints of each line. null if
 * every start would cross a label.
 *
 * @param {number} px - the leader's end x
 * @param {number} py - the leader's end y
 * @param {TextRect[]} rects - one box per line of text
 * @param {Box[]} boxes - every label's box
 * @param {number} self - index of this label's box
 * @returns {Point|null} the point, or null if every start crosses a label
 */
function textLeaderStart(px, py, rects, boxes, self) {
    var cands = [], k;
    for (k = 0; k < rects.length; k++) {
        var r = rects[k], mx = (r.x0 + r.x1) / 2, my = (r.y0 + r.y1) / 2;
        cands.push(nearestOnRects(px, py, [r]),
            [r.x0, r.y0], [r.x1, r.y0], [r.x0, r.y1], [r.x1, r.y1],
            [mx, r.y0], [mx, r.y1], [r.x0, my], [r.x1, my]);
    }
    var best = null, bestD = Infinity;
    for (k = 0; k < cands.length; k++) {
        var c = cands[k]; if (!c) continue;
        var d = (c[0] - px) * (c[0] - px) + (c[1] - py) * (c[1] - py);
        if (d >= bestD) continue;
        // the line must not cut through the label's own other lines of text
        var own = false;
        for (var q = 0; q < rects.length && !own; q++) {
            var t = segEnterT(px, py, c[0] - px, c[1] - py, rects[q].x0, rects[q].y0, rects[q].x1, rects[q].y1);
            if (t !== null && t < 0.999) own = true;
        }
        if (own || segHitsLabels([c[0], c[1], px, py], boxes, self)) continue;
        best = c; bestD = d;
    }
    return best;
}

/**
 * Finds how far along a segment it first enters a rectangle.
 *
 * @param {number} x1 - segment start x
 * @param {number} y1 - segment start y
 * @param {number} dx - segment length in x
 * @param {number} dy - segment length in y
 * @param {number} minX - left
 * @param {number} minY - lower y
 * @param {number} maxX - right
 * @param {number} maxY - upper y
 * @returns {number|null} 0 to 1, or null if it misses
 */
function segEnterT(x1, y1, dx, dy, minX, minY, maxX, maxY) {
    var t0 = 0, t1 = 1;
    var p = [-dx, dx, -dy, dy], q = [x1 - minX, maxX - x1, y1 - minY, maxY - y1];
    for (var k = 0; k < 4; k++) {
        if (p[k] === 0) { if (q[k] < 0) return null; }
        else {
            var r = q[k] / p[k];
            if (p[k] < 0) { if (r > t1) return null; if (r > t0) t0 = r; }
            else { if (r < t0) return null; if (r < t1) t1 = r; }
        }
    }
    return t0;
}

/**
 * Tests whether a segment touches a rectangle (Liang-Barsky clipping).
 *
 * @param {number} x1 - start x
 * @param {number} y1 - start y
 * @param {number} x2 - end x
 * @param {number} y2 - end y
 * @param {number} minX - left
 * @param {number} minY - lower y
 * @param {number} maxX - right
 * @param {number} maxY - upper y
 * @returns {boolean} true if it does
 */
function segHitsRect(x1, y1, x2, y2, minX, minY, maxX, maxY) {
    var dx = x2 - x1, dy = y2 - y1, t0 = 0, t1 = 1;
    var p = [-dx, dx, -dy, dy], q = [x1 - minX, maxX - x1, y1 - minY, maxY - y1];
    for (var k = 0; k < 4; k++) {
        if (p[k] === 0) {
            if (q[k] < 0) return false;
        } else {
            var r = q[k] / p[k];
            if (p[k] < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
            else { if (r < t0) return false; if (r < t1) t1 = r; }
        }
    }
    return true;
}

/**
 * Tests whether a box crosses any edge of a shape. No code calls it at present.
 *
 * @param {number} cx - box center x
 * @param {number} cy - box center y
 * @param {number} hw - half the box's width
 * @param {number} hh - half its height
 * @param {Rings} rings - the shape's outlines
 * @returns {boolean} true if it does
 */
function rectTouchesRings(cx, cy, hw, hh, rings) {
    var minX = cx - hw, maxX = cx + hw, minY = cy - hh, maxY = cy + hh;
    for (var k = 0; k < rings.length; k++) {
        var ring = rings[k];
        for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            var a = ring[j], b = ring[i];
            if ((a[0] < minX && b[0] < minX) || (a[0] > maxX && b[0] > maxX) ||
                (a[1] < minY && b[1] < minY) || (a[1] > maxY && b[1] > maxY)) continue;
            if (segHitsRect(a[0], a[1], b[0], b[1], minX, minY, maxX, maxY)) return true;
        }
    }
    return false;
}

/**
 * Places every label so that none overlap. It runs several passes in different orders and
 * keeps the one with the fewest crossing leaders, then the fewest labels off their district,
 * then the least movement.
 *
 * Place labels so no two overlap.
 *   items: [{x, y: the pole; w, h: label box size; rings: its parent path;
 *            area: parent area; fixed: true for the selected label (placed first)}]
 *   o:     {gap: clear space between labels, maxR: how far to search (map diagonal)}
 * Order: the selected label first, then labels of the smallest paths first (they
 * have the least room), so larger paths' labels are the ones that move.
 * Each label stays on its pole if that spot is clear. The selected label also has
 * to fit inside its path there, or cover no other label's pole spot; if it would,
 * it moves too. Otherwise a label moves to the nearest clear spot, searching
 * outward in rings:
 *   1. a spot where the whole label is inside its path, or else on the path
 *      (its center inside it), as near as possible;
 *   2. only if the path has no such spot: the nearest clear spot outside, ALWAYS
 *      with a leader line from the label's box to its path.
 * Labels never overlap other labels or leader lines. Returns, per item,
 * {x, y, where: 'pole' | 'inside' | 'boundary' | 'outside' | 'unresolved', leader,
 * crossing: true if no leader route avoided every label} with
 * leader = [x1, y1, x2, y2] (box edge -> point of its path) or null.
 *
 * Goal: the most labels over their own path and the fewest leader lines (not the
 * fewest labels moved). Placement is greedy, so the order matters: a label placed
 * early keeps its spot and later ones work around it. So several orders are
 * tried. After each pass, every label that ended up off its path (with a leader)
 * is promoted to be placed earlier next time, where it can claim room on its own
 * path while its neighbors, which have room to spare, shift within theirs. The
 * best pass wins, scored by: fewest leaders crossing a label, then fewest labels
 * off their path, then the least total movement. o.passes caps the passes (8).
 *
 * With o.besideDot, a callout goes right beside its dot, without a leader, if there is room. A
 * range label marked away is placed last, outside its range, with a line to it.
 *
 * With o.bounds, every label stays inside that area, out of the margin. If that leaves a label with
 * no clear spot at all, the labels are placed again without that limit, because labels never
 * overlap.
 *
 * @param {LabelItem[]} items - the labels to place
 * @param {PlacementOptions} o - the options
 * @returns {Placement[]} one position per label, in the same order
 */
function resolveLabels(items, o) {
    var rank = [], i, best = null, bestScore = null, stale = 0, passes = o.passes || 8;
    for (i = 0; i < items.length; i++) rank.push(0);
    for (var pass = 0; pass < passes; pass++) {
        var order = [];
        for (i = 0; i < items.length; i++) order.push(i);
        order.sort(function (a, b) {
            var A = items[a], B = items[b];
            if (!!A.fixed !== !!B.fixed) return A.fixed ? -1 : 1;
            if (!!A.away !== !!B.away) return A.away ? 1 : -1;   // range labels take what is left
            return (rank[b] - rank[a]) || ((A.area || 0) - (B.area || 0)) || (a - b);
        });
        var res = resolveLabelsOnce(items, o, order);
        var off = 0, cross = 0, moved = 0;
        for (i = 0; i < res.length; i++) {
            if (res[i].where === 'unresolved' || (res[i].where === 'outside' && !res[i].away)) off++;
            if (res[i].crossing) cross++;
            moved += Math.sqrt(Math.pow(res[i].x - items[i].x, 2) + Math.pow(res[i].y - items[i].y, 2));
        }
        var score = [cross, off, moved];
        if (!bestScore || score[0] < bestScore[0] || (score[0] === bestScore[0] &&
            (score[1] < bestScore[1] || (score[1] === bestScore[1] && score[2] < bestScore[2] - 1e-9)))) {
            best = res; bestScore = score; stale = 0;
        } else if (++stale >= 2 && bestScore[0] === 0) break;
        if (off === 0) break;
        // Promote the labels that ended up off their path (most recent pass first).
        var promoted = false;
        for (i = 0; i < res.length; i++) {
            if (!items[i].fixed && !res[i].away && (res[i].where === 'outside' || res[i].where === 'unresolved')) {
                rank[i] = pass + 1; promoted = true;
            }
        }
        if (!promoted) break;
    }
    if (o.bounds) {
        var stuck = false, free = {}, key;
        for (i = 0; i < best.length; i++) if (best[i].where === 'unresolved') stuck = true;
        if (stuck) {
            for (key in o) if (key !== 'bounds') free[key] = o[key];
            return resolveLabels(items, free);
        }
    }
    return best;
}

/**
 * Lists the sizes a label may take, from full size down to the smallest allowed.
 *
 * The font-size steps a label may take: full size, then down to 1 - max
 * (max 0.05 = up to 5% smaller), e.g. [1, 0.975, 0.95].
 *
 * @param {number} max - most a label may shrink (0.07 = 7%)
 * @returns {number[]} scale factors, largest first
 */
function shrinkSteps(max) {
    max = Math.max(0, Math.min(0.5, max || 0));
    return max > 0 ? [1, 1 - max / 2, 1 - max] : [1];
}

/**
 * Does one placement pass: places each label in the given order, then tries to remove leaders
 * and unwrap labels.
 *
 * @param {LabelItem[]} items - the labels
 * @param {PlacementOptions} o - the options
 * @param {number[]} order - label indexes in the order to place them
 * @returns {Placement[]} one position per label
 */
function resolveLabelsOnce(items, o, order) {
    var gap = o.gap || 0, placed = [], leaders = [], out = [], i;
    for (i = 0; i < items.length; i++) out.push(null);
    // Fixed obstacles no label may cover (o.obstacles: [{x, y, hw, hh}]), e.g. the
    // dot marking a selected district inside a range.
    if (o.obstacles) for (i = 0; i < o.obstacles.length; i++) {
        var ob = o.obstacles[i];
        placed.push({ x: ob.x, y: ob.y, hw: ob.hw, hh: ob.hh, idx: -1, obstacle: true });
    }

    /**
     * Tests whether a box is inside the area for labels (o.bounds), if there is one.
     *
     * @param {number} cx - box center x
     * @param {number} cy - box center y
     * @param {number} hw - half its width
     * @param {number} hh - half its height
     * @returns {boolean} true if it is
     */
    function inBounds(cx, cy, hw, hh) {
        var b = o.bounds;
        return !b || (cx - hw >= b.minX && cx + hw <= b.maxX && cy - hh >= b.minY && cy + hh <= b.maxY);
    }
    /**
     * Tests whether a box is inside the area for labels and clear of every placed label,
     * obstacle and leader.
     *
     * @param {number} cx - box center x
     * @param {number} cy - box center y
     * @param {number} hw - half its width
     * @param {number} hh - half its height
     * @returns {boolean} true if clear
     */
    function clear(cx, cy, hw, hh) {
        var k;
        if (!inBounds(cx, cy, hw, hh)) return false;
        for (k = 0; k < placed.length; k++) {
            var p = placed[k];
            if (Math.abs(cx - p.x) < hw + p.hw + gap && Math.abs(cy - p.y) < hh + p.hh + gap) return false;
        }
        for (k = 0; k < leaders.length; k++) {
            var l = leaders[k];
            if (segHitsRect(l[0], l[1], l[2], l[3], cx - hw - gap / 2, cy - hh - gap / 2, cx + hw + gap / 2, cy + hh + gap / 2)) return false;
        }
        return true;
    }
    /**
     * Tests whether a leader crosses any label placed so far.
     *
     * @param {Segment} seg - [x1, y1, x2, y2]
     * @returns {boolean} true if it does
     */
    function leaderCrossesLabels(seg) {
        for (var k = 0; k < placed.length; k++) {
            var p = placed[k];
            if (p.obstacle) continue;
            if (segHitsRect(seg[0], seg[1], seg[2], seg[3], p.x - p.hw, p.y - p.hh, p.x + p.hw, p.y + p.hh)) return true;
        }
        return false;
    }
    /**
     * Draws a straight leader from the edge of a label's box to a point.
     *
     * @param {number} cx - box center x
     * @param {number} cy - box center y
     * @param {number} hw - half its width
     * @param {number} hh - half its height
     * @param {number} px - end x
     * @param {number} py - end y
     * @returns {Segment|null} the leader, or null if the box covers the point
     */
    function leaderFor(cx, cy, hw, hh, px, py) {
        var dx = px - cx, dy = py - cy;
        var s = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
        if (s >= 1) return null;
        return [cx + dx * s, cy + dy * s, px, py];
    }
    /**
     * Lists points of a district where a leader may end, nearest its label point first.
     *
     * @param {LabelItem} it - the label
     * @param {number} bx0 - left of the district's bounds
     * @param {number} by0 - lower y of the bounds
     * @param {number} bx1 - right of the bounds
     * @param {number} by1 - upper y of the bounds
     * @returns {Array.<number[]>} up to 60 points as [x, y, squared distance]
     */
    function freePoints(it, bx0, by0, bx1, by1) {
        var pts = [], n = 30, k;
        /**
         * Tests whether a placed label covers a point.
         *
         * @param {number} px - point x
         * @param {number} py - point y
         * @returns {boolean} true if covered
         */
        function covered(px, py) {
            for (k = 0; k < placed.length; k++) {
                var p = placed[k];
                if (p.obstacle) continue;
                if (Math.abs(px - p.x) <= p.hw + gap && Math.abs(py - p.y) <= p.hh + gap) return true;
            }
            return false;
        }
        // The unaltered midpoint can be outside the district; a leader has to reach the district.
        if (!covered(it.x, it.y) && insideRings(it.x, it.y, it.rings)) pts.push([it.x, it.y, 0]);
        for (var gx = 0; gx <= n; gx++) for (var gy = 0; gy <= n; gy++) {
            var px = bx0 + gx * (bx1 - bx0) / n, py = by0 + gy * (by1 - by0) / n;
            if (covered(px, py) || !insideRings(px, py, it.rings)) continue;
            pts.push([px, py, (px - it.x) * (px - it.x) + (py - it.y) * (py - it.y)]);
        }
        // Nothing inside is uncovered (a label sits on most of the path): points
        // on its outline will do, so the line still touches its parent.
        if (pts.length === 0) {
            for (var r = 0; r < it.rings.length; r++) {
                var ring = it.rings[r], every = Math.max(1, Math.floor(ring.length / 200));
                for (var v = 0; v < ring.length; v += every) {
                    var vx = ring[v][0], vy = ring[v][1];
                    if (!covered(vx, vy)) pts.push([vx, vy, (vx - it.x) * (vx - it.x) + (vy - it.y) * (vy - it.y)]);
                }
            }
        }
        pts.sort(function (a, b) { return a[2] - b[2]; });
        return pts.slice(0, 60);
    }
    /**
     * Finds the shortest leader to a district that crosses no label.
     *
     * @param {number} cx - box center x
     * @param {number} cy - box center y
     * @param {number} hw - half its width
     * @param {number} hh - half its height
     * @param {Point[]} free - possible end points, from freePoints
     * @returns {Segment|null} the leader, or null if there is none
     */
    function cleanLeader(cx, cy, hw, hh, free) {
        var best = null, bestLen = Infinity;
        for (var f = 0; f < free.length; f++) {
            var sg = leaderFor(cx, cy, hw, hh, free[f][0], free[f][1]);
            if (!sg) return null;                   // the box already covers its path
            var len = (sg[2] - sg[0]) * (sg[2] - sg[0]) + (sg[3] - sg[1]) * (sg[3] - sg[1]);
            if (len < bestLen && !leaderCrossesLabels(sg)) { best = sg; bestLen = len; }
        }
        return best;
    }
    /**
     * Makes the last-resort position: a clear spot whose leader crosses another label.
     *
     * Nearest clear spot when no leader can avoid every label: a leader is still
     * drawn (a label off its path always has one), to the nearest free point of
     * its path, or to the pole.
     *
     * @param {Point} c - the spot [x, y]
     * @param {LabelItem} it - the label
     * @param {number} hw - half its width
     * @param {number} hh - half its height
     * @param {Point[]} free - possible end points
     * @returns {Placement} a position marked as crossing
     */
    function fallbackOutside(c, it, hw, hh, free) {
        var sg = null, f;
        for (f = 0; f < free.length && !sg; f++) sg = leaderFor(c[0], c[1], hw, hh, free[f][0], free[f][1]);
        if (!sg) sg = leaderFor(c[0], c[1], hw, hh, it.x, it.y);
        return { x: c[0], y: c[1], where: 'outside', leader: sg, crossing: true };
    }
    // Extra obstacles while placing the selected label: the other labels' boxes
    // at their poles, so the selected label doesn't push them off their paths.
    var reserved = [];
    /**
     * Tests whether a leader would be long enough to read as a line.
     *
     * Is the leader's end far enough from the label's box (nearest point, where
     * the drawn line will start) to show a readable line?
     *
     * @param {Segment} sg - the leader
     * @param {number} cx - box center x
     * @param {number} cy - box center y
     * @param {number} hw - half its width
     * @param {number} hh - half its height
     * @returns {boolean} true if it is
     */
    function longEnough(sg, cx, cy, hw, hh) {
        if (!o.minLeader) return true;
        var dx = Math.max(0, Math.abs(sg[2] - cx) - hw), dy = Math.max(0, Math.abs(sg[3] - cy) - hh);
        return Math.sqrt(dx * dx + dy * dy) >= o.minLeader;
    }
    /**
     * Tests whether a leader crosses any reserved spot. A spot that contains the leader's own
     * end is ignored, because it can't be avoided.
     *
     * @param {Segment} sg - the leader
     * @param {Box[]} boxes - reserved spots { x, y, hw, hh }
     * @returns {boolean} true if it does
     */
    function segHitsBoxes(sg, boxes) {
        for (var k = 0; k < boxes.length; k++) {
            var p = boxes[k], g = gap / 2;
            // a reserved spot that holds the leader's end (the callout dot) can't be avoided
            if (Math.abs(sg[2] - p.x) <= p.hw + g && Math.abs(sg[3] - p.y) <= p.hh + g) continue;
            if (segHitsRect(sg[0], sg[1], sg[2], sg[3], p.x - p.hw - g, p.y - p.hh - g, p.x + p.hw + g, p.y + p.hh + g)) return true;
        }
        return false;
    }
    /**
     * Tests whether a box keeps the required gap from a list of boxes.
     *
     * @param {number} cx - box center x
     * @param {number} cy - box center y
     * @param {number} hw - half its width
     * @param {number} hh - half its height
     * @param {Box[]} boxes - boxes { x, y, hw, hh }
     * @returns {boolean} true if clear
     */
    function clearOf(cx, cy, hw, hh, boxes) {
        for (var k = 0; k < boxes.length; k++) {
            var p = boxes[k];
            if (Math.abs(cx - p.x) < hw + p.hw + gap && Math.abs(cy - p.y) < hh + p.hh + gap) return false;
        }
        return true;
    }

    // Does a box cover any filled (drawn) district path? The drawn paths are the
    // shapes of all labels except callouts (whose district shows only as a dot).
    var mapShapes = null;
    /**
     * Tests whether a box covers any drawn district, to find blank areas for a callout label.
     *
     * @param {number} cx - box center x
     * @param {number} cy - box center y
     * @param {number} hw - half its width
     * @param {number} hh - half its height
     * @param {boolean} [edgesOnly] - true to look only for borders the box crosses
     * @returns {boolean} true if it does
     */
    function overMap(cx, cy, hw, hh, edgesOnly) {
        if (!mapShapes) {
            mapShapes = [];
            for (var k = 0; k < items.length; k++) {
                if (items[k].callout) continue;
                mapShapes.push({ rings: items[k].rings, b: bbox(items[k]) });

            }
        }
        var x0 = cx - hw, y0 = cy - hh, x1 = cx + hw, y1 = cy + hh;
        for (var m = 0; m < mapShapes.length; m++) {
            var s = mapShapes[m];
            if (s.b[2] < x0 || s.b[0] > x1 || s.b[3] < y0 || s.b[1] > y1) continue;
            if (!edgesOnly && insideRings(cx, cy, s.rings)) return true;
            for (var r2 = 0; r2 < s.rings.length; r2++) {
                var ring = s.rings[r2];
                for (var i2 = 0, j2 = ring.length - 1; i2 < ring.length; j2 = i2++)
                    if (segHitsRect(ring[j2][0], ring[j2][1], ring[i2][0], ring[i2][1], x0, y0, x1, y1)) return true;
            }
        }
        return false;
    }
    /**
     * Copies a position, so that later changes to one copy don't affect the other.
     *
     * @param {Placement} res - the position
     * @returns {Placement} the copy
     */
    function copyPlacement(res) {
        var r = {}, key;
        for (key in res) r[key] = res[key];
        if (res.leader) r.leader = res.leader.slice(0, 4);
        return r;
    }
    /**
     * Slides the selected label, once it needs a leader, to the spot where the leader runs best
     * through the gaps between the other labels. It weighs the leader's length, how closely the
     * leader passes other labels (o.leaderRoom), and how much of the label covers districts.
     *
     * @param {Placement} res - the position found so far, with its leader
     * @param {number} hw - half the label's width
     * @param {number} hh - half its height
     * @returns {Placement|null} the best position, or null if no spot is suitable
     */
    function slideToGap(res, hw, hh) {
        var ex = res.leader[2], ey = res.leader[3], em = o.leaderRoom, best = null, low = Infinity;
        var span = Math.sqrt(Math.pow(res.leader[0] - ex, 2) + Math.pow(res.leader[1] - ey, 2)), reach = 1.6 * span + 2 * em, near = [], k;
        for (k = 0; k < reserved.length; k++) {
            var q = reserved[k];
            if (Math.abs(q.x - ex) < reach + q.hw + em && Math.abs(q.y - ey) < reach + q.hh + em) near.push(q);
        }
        /**
         * Measures how far a point, or a box centered on it, is from a label.
         *
         * @param {number} px - point x
         * @param {number} py - point y
         * @param {Box} p - the label's box
         * @param {number} [w=0] - half the width of the box centered on the point
         * @param {number} [h=0] - half its height
         * @returns {number} the distance, 0 if they touch
         */
        function boxDistance(px, py, p, w, h) {
            var dx = Math.max(0, Math.abs(px - p.x) - p.hw - (w || 0)), dy = Math.max(0, Math.abs(py - p.y) - p.hh - (h || 0));
            return Math.sqrt(dx * dx + dy * dy);
        }
        /**
         * Adds up how closely a line passes the other labels.
         *
         * @param {number} sx - start x
         * @param {number} sy - start y
         * @returns {number} the cost, 0 if it keeps o.leaderRoom from every label
         */
        function crowding(sx, sy) {
            var cost = 0;
            for (var m = 0; m < near.length; m++) {
                // a label close to the leader's end can't be avoided, so only a closer pass counts
                var p = near[m], least = Math.min(em, boxDistance(ex, ey, p)), end = least;
                if (Math.min(sx, ex) - p.x > p.hw + em || p.x - Math.max(sx, ex) > p.hw + em || Math.min(sy, ey) - p.y > p.hh + em || p.y - Math.max(sy, ey) > p.hh + em) continue;
                for (var n = 0; n <= 14; n++) {
                    least = Math.min(least, boxDistance(sx + (ex - sx) * n / 14, sy + (ey - sy) * n / 14, p));
                }
                cost += 4 * (end - least) / em;
            }
            return cost;
        }
        /**
         * Rates a spot, with the leader starting at each of several points along the label's edge
         * nearest the district, and keeps the best.
         *
         * @param {number} cx - box center x
         * @param {number} cy - box center y
         */
        function rate(cx, cy) {
            var sx0 = Math.max(cx - hw, Math.min(cx + hw, ex)), sy = Math.max(cy - hh, Math.min(cy + hh, ey));
            var lineLen = Math.sqrt((ex - sx0) * (ex - sx0) + (ey - sy) * (ey - sy));
            if (lineLen < (o.minLeader || 0) || lineLen / em >= low) return;
            if (!clear(cx, cy, hw, hh) || !clearOf(cx, cy, hw, hh, reserved)) return;
            var off = blankShare(cx, cy, hw, hh), base = 1.5 * (1 - off);
            if (res.blank && off < 1) return;
            // stay on the side of the district found first, if both are as good
            if ((cy - ey) * (res.y - ey) < 0) base += 3;
            // leave the neighbors room to shift
            for (var m = 0; m < near.length; m++) base += 0.7 * (1 - Math.min(em, boxDistance(cx, cy, near[m], hw, hh)) / em);
            if (base + lineLen / em >= low) return;
            for (var a = -4; a <= 3; a++) {
                // a = -4: the nearest point; the rest are spread along the top or bottom edge
                if (a > -4 && sy === ey) break;
                var sx = a === -4 ? sx0 : cx + a * 0.3 * hw;
                var cost = base + Math.sqrt((ex - sx) * (ex - sx) + (ey - sy) * (ey - sy)) / em;
                // the label should lean the way its line does, not hang back over the district
                if ((sx - ex) * (cx - sx) < 0) cost += Math.min(1, Math.abs(sx - ex) / em) * Math.abs(cx - sx) / hw;
                if (cost >= low) continue;
                var sg = [sx, sy, ex, ey];
                cost += crowding(sx, sy);
                if (cost >= low || segHitsBoxes(sg, reserved) || leaderCrossesLabels(sg)) continue;
                low = cost;
                best = { x: cx, y: cy, where: 'outside', leader: sg, aimed: true, blank: res.blank, cost: cost };
            }
        }
        rate(res.x, res.y);
        // a coarse search, then a finer one around the best spot
        var x, y;
        for (y = ey - reach - hh; y <= ey + reach + hh; y += hh)
            for (x = ex - reach - hw; x <= ex + reach + hw; x += hh) rate(x, y);
        if (best) {
            var bx = best.x, by = best.y;
            for (y = -3; y <= 3; y++) for (x = -3; x <= 3; x++) if (x || y) rate(bx + x * hh / 4, by + y * hh / 4);
        }
        return best;
    }
    /**
     * Works out how much of a box is off the map.
     *
     * @param {number} cx - box center x
     * @param {number} cy - box center y
     * @param {number} hw - half its width
     * @param {number} hh - half its height
     * @returns {number} the share, 0 to 1, from 21 points spread over the box
     */
    function blankShare(cx, cy, hw, hh) {
        overMap(cx, cy, hw, hh);   // lists the drawn districts, once
        var off = 0;
        for (var a = -3; a <= 3; a++) for (var b = -1; b <= 1; b++) {
            var x = cx + a * hw / 3, y = cy + b * hh, on = false;
            for (var m = 0; m < mapShapes.length && !on; m++) {
                var s = mapShapes[m];
                on = x >= s.b[0] && x <= s.b[2] && y >= s.b[1] && y <= s.b[3] && insideRings(x, y, s.rings);
            }
            if (!on) off++;
        }
        return off / 21;
    }
    /**
     * Places a callout right beside its dot, with no leader line. It prefers a spot off the map,
     * then one to the left or right of the dot, then the closest. It never covers another
     * label's starting point.
     *
     * @param {LabelItem} it - the selected label
     * @returns {Object|null} { res: Placement, hw, hh }, or null if there is no room
     */
    function placeBeside(it) {
        var v = it.alts ? it.alts[0] : it, hw = v.w / 2, hh = v.h / 2, dot = null, best = null, low = Infinity, k;
        for (k = 0; k < placed.length; k++) if (placed[k].obstacle) dot = placed[k];
        if (!dot) return null;
        for (var far = 0; far <= 5; far++) {
            var g = gap * 1.05 + far * 0.2 * hh;
            for (var side = 0; side < 4; side++) for (var t = -4; t <= 4; t++) {
                var along = t / 4, level = side < 2;
                var cx = level ? dot.x + (side ? 1 : -1) * (dot.hw + g + hw) : dot.x + along * hw;
                var cy = level ? dot.y + along * hh : dot.y + (side === 2 ? 1 : -1) * (dot.hh + g + hh);
                if (!clear(cx, cy, hw, hh) || !clearOf(cx, cy, hw, hh, reserved)) continue;
                var cost = far * 0.15 + 3 * (1 - blankShare(cx, cy, hw, hh)) + (level ? 0 : 0.8) + Math.abs(along) * 0.3;
                if (cost < low) { low = cost; best = [cx, cy]; }
            }
        }
        if (!best) return null;
        return { res: { x: best[0], y: best[1], where: 'beside', leader: null, scale: 1, alt: 0 }, hw: hw, hh: hh };
    }
    /**
     * Draws the line from a range's label to the range. It heads for the range's label point but
     * stops a short way inside the range.
     *
     * @param {LabelItem} it - the range label
     * @param {number} cx - box center x
     * @param {number} cy - box center y
     * @param {number} hw - half its width
     * @param {number} hh - half its height
     * @returns {Segment|null} the line, or null if the box covers the label point
     */
    function lineToRange(it, cx, cy, hw, hh) {
        var full = leaderFor(cx, cy, hw, hh, it.x, it.y);
        if (!full) return null;
        for (var n = 1; n < 40; n++) {
            var x = full[0] + (full[2] - full[0]) * n / 40, y = full[1] + (full[3] - full[1]) * n / 40;
            if (pointToPolygonDist(x, y, it.rings) >= (o.arrowDepth || 0)) return [full[0], full[1], x, y];
        }
        return full;
    }
    /**
     * Places a range's label outside the range: at the nearest clear spot that crosses no border,
     * off the map or within one other district. A spot that crosses a border is used only if no
     * other turns up within 2.5 times its distance.
     *
     * @param {LabelItem} it - the range label
     * @param {number} [limit] - how far to look; the whole map if left out
     * @returns {Object|null} { res: Placement, hw, hh, far }, or null if there is no such spot;
     *   far is the distance from the range's label point, times 2.5 if the spot crosses a border
     */
    function placeAway(it, limit) {
        var v = it.alts ? it.alts[it.awayAlt || 0] : it, hw = v.w / 2, hh = v.h / 2;
        limit = limit || o.maxR || 0;
        var step = Math.max(Math.min(hw, hh), (o.maxR || 0) / 2000), second = null, secondRad = 0, found = null;
        for (var rad = step; rad <= limit && !found; rad += step) {
            if (second && rad > secondRad * 2.5) break;
            var count = Math.max(8, Math.ceil(2 * Math.PI * rad / step)), angs = [], a;
            for (a = 0; a < count; a++) angs.push(2 * Math.PI * a / count);
            angs.sort(function (p, q) { return Math.abs(Math.sin(p)) - Math.abs(Math.sin(q)) || p - q; });
            for (a = 0; a < count && !found; a++) {
                var cx = it.x + rad * Math.cos(angs[a]), cy = it.y + rad * Math.sin(angs[a]);
                if (!clear(cx, cy, hw, hh) || insideRings(cx, cy, it.rings) || rectTouchesRings(cx, cy, hw + gap, hh + gap, it.rings)) continue;
                var crosses = overMap(cx, cy, hw, hh, true);
                if (crosses && second) continue;
                var sg = lineToRange(it, cx, cy, hw, hh), blocked = !sg || leaderCrossesLabels(sg);
                for (var k = 0; k < placed.length && !blocked; k++) {
                    var p = placed[k];
                    if (p.obstacle && segHitsRect(sg[0], sg[1], sg[2], sg[3], p.x - p.hw - gap, p.y - p.hh - gap, p.x + p.hw + gap, p.y + p.hh + gap)) blocked = true;
                }
                if (blocked) continue;
                var ex = Math.max(0, Math.abs(sg[2] - cx) - hw), ey = Math.max(0, Math.abs(sg[3] - cy) - hh);
                if (Math.sqrt(ex * ex + ey * ey) < (o.minArrow || 0)) continue;
                var spot = { res: { x: cx, y: cy, where: 'outside', away: true, leader: sg, scale: 1, alt: it.awayAlt || 0 }, hw: hw, hh: hh, far: crosses ? rad * 2.5 : rad };
                if (!crosses) found = spot;
                else { second = spot; secondRad = rad; }
            }
        }
        return found || second;
    }
    /**
     * Places a range's label outside the range, moving one other label within its own district if
     * that brings the range's label a good deal closer (to 70% of the distance or less).
     *
     * @param {LabelItem} it - the range label
     * @returns {Object|null} { res: Placement, hw, hh }, or null if there is no spot
     */
    function placeAwayMoving(it) {
        var best = placeAway(it), reach = best ? best.far : (o.maxR || 0), move = null, k;
        var near = [];
        for (k = 0; k < placed.length; k++) {
            var p = placed[k];
            if (p.obstacle || items[p.idx].fixed || items[p.idx].away || out[p.idx].leader) continue;
            if (Math.sqrt(Math.pow(p.x - it.x, 2) + Math.pow(p.y - it.y, 2)) < reach) near.push(p.idx);
        }
        for (var n = 0; n < near.length; n++) {
            var idx = near[n], savePlaced = placed.slice(0), saveLeaders = leaders.slice(0), was = out[idx];
            lift([idx]);
            var tried = placeAway(it, reach * 0.7), spot = null;
            if (tried && tried.far <= reach * 0.7 && (!move || tried.far < move.away.far)) {
                placed.push({ x: tried.res.x, y: tried.res.y, hw: tried.hw, hh: tried.hh, idx: -2 });
                leaders.push(tried.res.leader);
                spot = clearPathSpot(idx);
                if (spot && spot.where !== 'boundary') move = { idx: idx, spot: spot, away: tried };
            }
            placed = savePlaced; leaders = saveLeaders; out[idx] = was;
        }
        if (!move) return best;
        lift([move.idx]);
        put(move.idx, move.spot);
        return move.away;
    }
    /**
     * Finds the best spot for one label: its own point, then inside its district, then partly
     * inside, then outside with a leader. It also picks the largest size that works there.
     *
     * @param {LabelItem} it - the label
     * @param {number} hw0 - half its full width
     * @param {number} hh0 - half its full height
     * @returns {Object} { res: Placement, hw, hh }, where hw and hh are the half sizes used
     */
    function placeOne(it, hw0, hh0) {
            var hw = hw0, hh = hh0, res = null, steps = shrinkSteps(o.shrink), poleScale = null, minScale = steps[steps.length - 1];
            if (!it.callout) {
                var firstClear = null;
                for (var si = 0; si < steps.length; si++) {
                    var sw = hw0 * steps[si], sh = hh0 * steps[si];
                    if (!clear(it.x, it.y, sw, sh)) continue;
                    var fitsP = rectFits(it.x, it.y, sw, sh, it.rings);
                    if (it.fixed && !fitsP && !clearOf(it.x, it.y, sw, sh, reserved)) continue;
                    if (fitsP) { poleScale = steps[si]; break; }
                    if (firstClear === null) firstClear = steps[si];
                }
                if (poleScale === null) poleScale = firstClear;
            }
            if (poleScale !== null) {
                hw = hw0 * poleScale; hh = hh0 * poleScale;
                res = { x: it.x, y: it.y, where: 'pole', leader: null, scale: poleScale };
            } else {
                // Search at the smallest size (more room), then grow back as far as
                // the spot allows.
                hw = hw0 * minScale; hh = hh0 * minScale;
                // How far "on the path" can reach: the path's box plus the label's size.
                var bb = bbox(it), bx0 = bb[0], by0 = bb[1], bx1 = bb[2], by1 = bb[3];
                var reach = Math.max(Math.abs(bx0 - it.x), Math.abs(bx1 - it.x)) + hw;
                reach = Math.sqrt(reach * reach + Math.pow(Math.max(Math.abs(by0 - it.y), Math.abs(by1 - it.y)) + hh, 2));
                var step = Math.max(Math.min(hw, hh), (o.maxR || reach) / 2000);
                var maxR = Math.max(o.maxR || 0, reach);
                var outside = null, outsideClean = null, free = it.callout ? [[it.x, it.y, 0]] : null;
                // A callout prefers a blank area: a spot whose label covers no filled
                // district path. A spot over districts is used only when no blank spot
                // turns up within o.blankReach times its distance.
                var wantBlank = it.callout && o.preferBlank, outsideBlank = null, cleanRad = 0;
                // Horizontal moves are preferred: the search rings are ellipses that
                // reach only 1/vw as far up and down, so a move of d sideways ranks
                // with a move of d/vw vertically; within a ring, sideways spots are
                // tried first.
                var vw = Math.max(1, o.vertical || 1);
                for (var rad = step; rad <= maxR * vw && !res; rad += step) {
                    var count = Math.max(8, Math.ceil(2 * Math.PI * rad / step)), inside = null, boundary = null;
                    var angs = [];
                    for (var a = 0; a < count; a++) angs.push(2 * Math.PI * a / count);
                    angs.sort(function (p, q2) { return Math.abs(Math.sin(p)) - Math.abs(Math.sin(q2)) || p - q2; });
                    for (a = 0; a < count; a++) {
                        var ang = angs[a];
                        var cx = it.x + rad * Math.cos(ang), cy = it.y + rad * Math.sin(ang) / vw;
                        if (!clear(cx, cy, hw, hh)) continue;
                        var dist = Math.sqrt((cx - it.x) * (cx - it.x) + (cy - it.y) * (cy - it.y));
                        var fits = !it.callout && dist <= reach && cx + hw >= bx0 && cx - hw <= bx1 && cy + hh >= by0 && cy - hh <= by1 &&
                            rectFits(cx, cy, hw, hh, it.rings);
                        if (fits) { inside = [cx, cy]; break; }
                        // Anything not wholly inside its path must also keep clear of
                        // the other labels' pole spots when it is the selected label.
                        if (it.fixed && !clearOf(cx, cy, hw, hh, reserved)) continue;
                        // "On the path": the label's center is inside its own path.
                        // Off that, it is outside and gets a leader line.
                        if (!it.callout && dist <= reach && insideRings(cx, cy, it.rings)) {
                            if (!boundary) boundary = [cx, cy];
                            continue;
                        }
                        if (!outside) outside = [cx, cy];
                        if (!outsideClean || (wantBlank && !outsideBlank)) {
                            // A spot outside is only "clean" if a leader can reach an
                            // uncovered part of the path without crossing a label.
                            if (!free) free = freePoints(it, bx0, by0, bx1, by1);
                            var sg = cleanLeader(cx, cy, hw, hh, free);
                            // The selected label (a callout too) may go further out so
                            // that neither it nor its leader line pushes any other
                            // label off its spot.
                            if (sg && it.fixed && segHitsBoxes(sg, reserved)) sg = null;
                        // A leader must be long enough to read as a line.
                        if (sg && !longEnough(sg, cx, cy, hw, hh)) sg = null;
                            if (sg) {
                                var spot = { x: cx, y: cy, leader: sg };
                                if (!outsideClean) { outsideClean = spot; cleanRad = rad; }
                                if (wantBlank && !outsideBlank && !overMap(cx, cy, hw, hh)) { outsideBlank = spot; spot.blank = true; }
                            }
                        }
                    }
                    if (inside) res = { x: inside[0], y: inside[1], where: 'inside', leader: null };
                    else if (boundary) res = { x: boundary[0], y: boundary[1], where: 'boundary', leader: null };
                    else if (wantBlank && outsideBlank) res = { x: outsideBlank.x, y: outsideBlank.y, where: 'outside', leader: outsideBlank.leader, blank: true };
                    else if (wantBlank && outsideClean && rad <= Math.max(cleanRad * (o.blankReach || 3), cleanRad + 16 * Math.max(hw, hh) * vw)) { /* keep looking for a blank area */ }
                    else if ((it.callout || rad > reach * vw) && outsideClean) res = { x: outsideClean.x, y: outsideClean.y, where: 'outside', leader: outsideClean.leader };
                    // No clean route near the path: settle for the nearest clear spot.
                    else if (rad > (reach + 12 * Math.max(hw, hh)) * vw && outside) res = fallbackOutside(outside, it, hw, hh, free || freePoints(it, bx0, by0, bx1, by1));
                }
                if (!res && outsideBlank) res = { x: outsideBlank.x, y: outsideBlank.y, where: 'outside', leader: outsideBlank.leader, blank: true };
                if (!res && outsideClean) res = { x: outsideClean.x, y: outsideClean.y, where: 'outside', leader: outsideClean.leader };
                if (!res && outside) res = fallbackOutside(outside, it, hw, hh, free || freePoints(it, bx0, by0, bx1, by1));
                if (!res && it.fixed && clear(it.x, it.y, hw, hh)) res = { x: it.x, y: it.y, where: 'pole', leader: null };
                if (!res) res = { x: it.x, y: it.y, where: 'unresolved', leader: null };
                res.scale = minScale;
                if (res.where !== 'unresolved') {
                    for (var gi = 0; gi < steps.length - 1; gi++) {
                        var gw = hw0 * steps[gi], gh = hh0 * steps[gi];
                        if (!clear(res.x, res.y, gw, gh)) continue;
                        if (res.where === 'inside' && !rectFits(res.x, res.y, gw, gh, it.rings)) continue;
                        if (res.blank && overMap(res.x, res.y, gw, gh)) continue;
                        if (it.fixed && res.where !== 'inside' && !clearOf(res.x, res.y, gw, gh, reserved)) continue;
                        if (res.leader) {
                            var lg = leaderFor(res.x, res.y, gw, gh, res.leader[2], res.leader[3]);
                            if (!lg || !longEnough(lg, res.x, res.y, gw, gh)) continue;
                            res.leader = lg;
                        }
                        res.scale = steps[gi]; hw = gw; hh = gh;
                        break;
                    }
                }
            }
            if (it.fixed && o.leaderRoom && res.where === 'outside' && res.leader && !res.crossing) {
                // Every allowed size is tried; a smaller one has to give a better gap.
                var from = res, lowest = Infinity;
                for (var sl = 0; sl < steps.length; sl++) {
                    var slid = slideToGap(from, hw0 * steps[sl], hh0 * steps[sl]);
                    if (!slid || slid.cost + 0.2 * sl >= lowest) continue;
                    lowest = slid.cost + 0.2 * sl;
                    slid.scale = steps[sl];
                    res = slid; hw = hw0 * steps[sl]; hh = hh0 * steps[sl];
                }
            }
        return { res: res, hw: hw, hh: hh };
    }

    for (var n = 0; n < order.length; n++) {
        var it = items[order[n]];
        reserved = [];
        if (it.fixed) {
            for (i = 0; i < items.length; i++) if (i !== order[n] && !items[i].away)
                reserved.push({ x: items[i].x, y: items[i].y, hw: items[i].w / 2, hh: items[i].h / 2 });
        }
        // Stay on the pole if it is clear; the selected label also stays when it
        // fits inside its path or covers no other label's pole spot.
        // A callout label (it.callout: its district is shown only as a dot at the
        // pole) never sits on the pole: it goes to the nearest clear spot, with a
        // leader from the dot.
        // Unwrapped labels are preferred: a label with several versions (it.alts,
        // fewest lines first) takes the version with the fewest lines that stays
        // on its district (a callout: that gets a clean leader). Only if none
        // does, the fewest-line version with a clean leader.
        var pick = null, vers = it.alts && it.alts.length > 1 ? it.alts : null;
        // The selected label comes first, so its spot is the same in every pass: find it once.
        var kept = it.fixed && n === 0 && it.firstPick && it.firstPick.bounds === o.bounds ? it.firstPick : null;
        if (kept) pick = { res: copyPlacement(kept.res), hw: kept.hw, hh: kept.hh };
        else if (it.callout && o.besideDot) pick = placeBeside(it);
        else if (it.away) pick = placeAwayMoving(it);
        if (pick) { /* placed */ }
        else if (vers) {
            var fallback = null;
            for (var va = 0; va < vers.length && !pick; va++) {
                var tr = placeOne(it, vers[va].w / 2, vers[va].h / 2), wh = tr.res.where;
                tr.res.alt = va;
                if (wh === 'pole' || wh === 'inside' || wh === 'boundary' ||
                    (it.callout && wh === 'outside' && !tr.res.crossing && (tr.res.blank || !(it.callout && o.preferBlank)))) pick = tr;
                else if (!fallback && wh !== 'unresolved' && !tr.res.crossing) fallback = tr;
            }
            if (!pick) pick = fallback;
            if (!pick) { pick = placeOne(it, it.w / 2, it.h / 2); pick.res.alt = it.alt || 0; }
        } else {
            pick = placeOne(it, it.w / 2, it.h / 2);
        }
        if (it.fixed && n === 0 && !kept) it.firstPick = { res: copyPlacement(pick.res), hw: pick.hw, hh: pick.hh, bounds: o.bounds };
        var res = pick.res;
        placed.push({ x: res.x, y: res.y, hw: pick.hw, hh: pick.hh, idx: order[n] });
        if (res.leader) { res.leader.idx = order[n]; leaders.push(res.leader); }
        out[order[n]] = res;
    }
    repairLeaders();
    chooseWraps();
    return out;

    /**
     * Unwraps labels after placement. A label on several lines goes back to the version with
     * the fewest lines that stays clear of every label and leader at its spot and is placed at
     * least as well: a label that fitted its district still fits, the selected label still
     * avoids the others, and a leader stays clean.
     */
    function chooseWraps() {
        for (var x = 0; x < items.length; x++) {
            var it = items[x], res = out[x];
            if (!it.alts || it.alts.length < 2 || res.where === 'unresolved' || res.away || res.where === 'beside') continue;
            var sc = res.scale || 1, cur = res.alt !== undefined ? res.alt : (it.alt || 0), me = null, k;
            if (cur === 0) continue;
            for (k = 0; k < placed.length; k++) if (placed[k].idx === x) me = placed[k];
            if (!me) continue;
            var wasFit = rectFits(res.x, res.y, me.hw, me.hh, it.rings), best = -1, bestLeader = res.leader;
            for (var a = 0; a < cur && best < 0; a++) {
                var hw = it.alts[a].w * sc / 2, hh = it.alts[a].h * sc / 2;
                if (!clearExcept(x, res.x, res.y, hw, hh)) continue;
                var fitsA = rectFits(res.x, res.y, hw, hh, it.rings);
                if ((res.where === 'inside' || wasFit) && !fitsA) continue;
                if (it.fixed && !fitsA && !it.callout && res.where !== 'outside') {
                    // the selected label must not cover the other labels' spots
                    var others = [];
                    for (k = 0; k < placed.length; k++) if (placed[k].idx !== x && !placed[k].obstacle) others.push(placed[k]);
                    if (!clearOf(res.x, res.y, hw, hh, others)) continue;
                }
                var ld = res.leader;
                if (ld) {
                    ld = leaderFor(res.x, res.y, hw, hh, ld[2], ld[3]);
                    if (!ld || leaderCrossesOthers(ld, x) || !longEnough(ld, res.x, res.y, hw, hh)) continue;
                }
                best = a; bestLeader = ld;
            }
            if (best < 0) continue;
            res.alt = best;
            me.hw = it.alts[best].w * sc / 2; me.hh = it.alts[best].h * sc / 2;
            if (res.leader && bestLeader !== res.leader) {
                for (k = 0; k < leaders.length; k++) if (leaders[k] === res.leader) { bestLeader.idx = x; leaders[k] = bestLeader; }
                res.leader = bestLeader;
            }
        }
    }
    /**
     * Tests whether a box is clear of every label and leader except one label's own.
     *
     * @param {number} x - index of the label to ignore
     * @param {number} cx - box center x
     * @param {number} cy - box center y
     * @param {number} hw - half its width
     * @param {number} hh - half its height
     * @returns {boolean} true if clear
     */
    function clearExcept(x, cx, cy, hw, hh) {
        var k;
        if (!inBounds(cx, cy, hw, hh)) return false;
        for (k = 0; k < placed.length; k++) {
            var p = placed[k];
            if (p.idx === x) continue;
            if (Math.abs(cx - p.x) < hw + p.hw + gap && Math.abs(cy - p.y) < hh + p.hh + gap) return false;
        }
        for (k = 0; k < leaders.length; k++) {
            var l = leaders[k];
            if (l.idx === x) continue;
            if (segHitsRect(l[0], l[1], l[2], l[3], cx - hw - gap / 2, cy - hh - gap / 2, cx + hw + gap / 2, cy + hh + gap / 2)) return false;
        }
        return true;
    }
    /**
     * Tests whether a leader crosses any label except its own.
     *
     * @param {Segment} seg - the leader
     * @param {number} x - index of its label
     * @returns {boolean} true if it does
     */
    function leaderCrossesOthers(seg, x) {
        for (var k = 0; k < placed.length; k++) {
            var p = placed[k];
            if (p.idx === x || p.obstacle) continue;
            if (segHitsRect(seg[0], seg[1], seg[2], seg[3], p.x - p.hw, p.y - p.hh, p.x + p.hw, p.y + p.hh)) return true;
        }
        return false;
    }
    // ---- Repair: bring labels with a leader back onto their own path. ----
    /**
     * Tries to bring labels with leaders back onto their own district by moving neighbors
     * within theirs.
     *
     * For each label off its path, try spots on its own path (center inside it,
     * nearest the pole first) that only overlap labels which are themselves on
     * their paths. Those labels are lifted, this one is placed, and each lifted
     * label must find another clear spot on ITS own path; if any can't, the
     * change is undone. Each success removes one leader line and moves no other
     * label off its path.
     */
    function repairLeaders() {
        for (var round = 0; round < 3; round++) {
            var improved = false;
            for (var x = 0; x < items.length; x++) {
                if (items[x].fixed || out[x].away || out[x].where !== 'outside') continue;
                if (tryRepair(x)) improved = true;
            }
            if (!improved) break;
        }
    }
    /**
     * Takes labels and their leaders off the map while a repair is tried.
     *
     * @param {number[]} idxs - indexes of the labels
     */
    function lift(idxs) {
        var keep = [], k, set = {};
        for (k = 0; k < idxs.length; k++) set['i' + idxs[k]] = true;
        for (k = 0; k < placed.length; k++) if (!set['i' + placed[k].idx]) keep.push(placed[k]);
        placed = keep; keep = [];
        for (k = 0; k < leaders.length; k++) if (!set['i' + leaders[k].idx]) keep.push(leaders[k]);
        leaders = keep;
    }
    /**
     * Puts a label on the map at a position and records it.
     *
     * @param {number} idx - the label's index
     * @param {Placement} res - its position
     */
    function put(idx, res) {
        var it = items[idx];
        placed.push({ x: res.x, y: res.y, hw: it.w / 2, hh: it.h / 2, idx: idx });
        if (res.leader) { res.leader.idx = idx; leaders.push(res.leader); }
        out[idx] = res;
    }
    /**
     * Gets the bounds of a label's district, worked out once.
     *
     * @param {LabelItem} it - the label
     * @returns {number[]} [min x, min y, max x, max y]
     */
    function bbox(it) {   // of the label's path; kept on the item for later passes
        if (it.bounds) return it.bounds;
        var b = [Infinity, Infinity, -Infinity, -Infinity];
        for (var r = 0; r < it.rings.length; r++) for (var q = 0; q < it.rings[r].length; q++) {
            var p = it.rings[r][q];
            if (p[0] < b[0]) b[0] = p[0]; if (p[0] > b[2]) b[2] = p[0];
            if (p[1] < b[1]) b[1] = p[1]; if (p[1] > b[3]) b[3] = p[1];
        }
        return (it.bounds = b);
    }
    /**
     * Lists spots inside a label's district, nearest its point first, preferring sideways
     * moves. Worked out once.
     *
     * @param {LabelItem} it - the label
     * @returns {Array.<number[]>} up to 150 spots as [x, y, weighted squared distance]
     */
    function pathSpots(it) {
        if (it.spots) return it.spots;
        var b = bbox(it), hw = it.w / 2, hh = it.h / 2, vw = Math.max(1, o.vertical || 1);
        var st = Math.max(Math.min(hw, hh) / 2, Math.max(b[2] - b[0], b[3] - b[1]) / 40), pts = [];
        for (var cx = b[0]; cx <= b[2]; cx += st) for (var cy = b[1]; cy <= b[3]; cy += st) {
            if (!insideRings(cx, cy, it.rings)) continue;
            var dx = cx - it.x, dy = (cy - it.y) * vw;
            pts.push([cx, cy, dx * dx + dy * dy]);
        }
        if (insideRings(it.x, it.y, it.rings)) pts.push([it.x, it.y, 0]);
        pts.sort(function (a, c) { return a[2] - c[2]; });
        return (it.spots = pts.slice(0, 150));
    }
    /**
     * Describes a spot on a label's own district: on its point, wholly inside, or partly
     * inside.
     *
     * @param {LabelItem} it - the label
     * @param {number} cx - spot x
     * @param {number} cy - spot y
     * @returns {Placement} a position without a leader
     */
    function onPathRes(it, cx, cy) {
        var hw = it.w / 2, hh = it.h / 2;
        var where = (cx === it.x && cy === it.y) ? 'pole' : (rectFits(cx, cy, hw, hh, it.rings) ? 'inside' : 'boundary');
        return { x: cx, y: cy, where: where, leader: null };
    }
    /**
     * Tests whether a box is clear of every leader.
     *
     * @param {number} cx - box center x
     * @param {number} cy - box center y
     * @param {number} hw - half its width
     * @param {number} hh - half its height
     * @returns {boolean} true if clear
     */
    function clearOfLeaders(cx, cy, hw, hh) {
        for (var k = 0; k < leaders.length; k++) {
            var l = leaders[k];
            if (segHitsRect(l[0], l[1], l[2], l[3], cx - hw - gap / 2, cy - hh - gap / 2, cx + hw + gap / 2, cy + hh + gap / 2)) return false;
        }
        return true;
    }
    /**
     * Finds the nearest clear spot on a label's own district.
     *
     * @param {number} idx - the label's index
     * @returns {Placement|null} a position, or null if there is none
     */
    function clearPathSpot(idx) {
        var it = items[idx], spots = pathSpots(it);
        for (var s = 0; s < spots.length; s++)
            if (clear(spots[s][0], spots[s][1], it.w / 2, it.h / 2)) return onPathRes(it, spots[s][0], spots[s][1]);
        return null;
    }
    /**
     * Tries to move one label back onto its district, shifting up to three neighbors.
     * Everything is put back if any of them can't be placed.
     *
     * @param {number} x - the label's index
     * @returns {boolean} true if it worked
     */
    function tryRepair(x) {
        var it = items[x], hw = it.w / 2, hh = it.h / 2, spots = pathSpots(it);
        for (var s = 0; s < spots.length; s++) {
            var cx = spots[s][0], cy = spots[s][1], blockers = [], ok = inBounds(cx, cy, hw, hh), k;
            for (k = 0; k < placed.length && ok; k++) {
                var p = placed[k];
                if (p.idx === x) continue;
                if (Math.abs(cx - p.x) < hw + p.hw + gap && Math.abs(cy - p.y) < hh + p.hh + gap) {
                    if (p.obstacle) { ok = false; break; }
                    var w = out[p.idx].where;
                    if (items[p.idx].fixed || w === 'outside' || w === 'unresolved' || blockers.length >= 3) ok = false;
                    else blockers.push(p.idx);
                }
            }
            if (!ok) continue;
            // Snapshot, then lift this label and its blockers.
            var savePlaced = placed.slice(0), saveLeaders = leaders.slice(0), saveOut = {};
            saveOut['i' + x] = out[x];
            for (k = 0; k < blockers.length; k++) saveOut['i' + blockers[k]] = out[blockers[k]];
            lift([x].concat(blockers));
            if (!clearOfLeaders(cx, cy, hw, hh)) { placed = savePlaced; leaders = saveLeaders; continue; }
            put(x, onPathRes(it, cx, cy));
            var all = true;
            for (k = 0; k < blockers.length && all; k++) {
                var r2 = clearPathSpot(blockers[k]);
                if (r2) put(blockers[k], r2); else all = false;
            }
            if (all) return true;
            placed = savePlaced; leaders = saveLeaders;
            out[x] = saveOut['i' + x];
            for (k = 0; k < blockers.length; k++) out[blockers[k]] = saveOut['i' + blockers[k]];
        }
        return false;
    }
}

/**
 * Places labels without leader lines, for small maps (MyCD). The selected label is always
 * shown. Every other label must sit on its own district, or it is hidden.
 *
 * - The selected label goes inside its district if it fits there. If it covers no more than
 *   half of a district it doesn't fit, it stays on its label point. Otherwise it goes right
 *   beside the district, or beside the dot that marks it, in a blank area if one is near.
 * - The others are placed from the largest district to the smallest, so where labels compete
 *   for space, the smallest districts lose theirs first. A label needs a spot where at least
 *   o.minOnDistrict of it is on its own district, clear of other labels and of the selected
 *   district. A range label with no such spot may use one with o.minOnRange of it on the range.
 * - A label left out gets a second chance: up to three neighbors may shift within their own
 *   districts to make room for it. If that fails, it and those neighbors may also be smaller:
 *   first halfway to their smallest size (minScale), then at it.
 *
 * @param {LabelItem[]} items - the labels to place
 * @param {PlacementOptions} o - the options
 * @returns {Placement[]} one position per label, in the same order; where is 'hidden' for a
 *   label to leave out, and 'beside' for a selected label next to its district
 */
function placeWithoutLeaders(items, o) {
    var gap = o.gap || 0, vw = Math.max(1, o.vertical || 1), placed = [], out = [], sel = null, order = [], level = 0, i;
    for (i = 0; i < items.length; i++) { out.push({ x: items[i].x, y: items[i].y, where: 'hidden', leader: null }); order.push(i); }
    order.sort(function (a, b) {
        if (!!items[a].fixed !== !!items[b].fixed) return items[a].fixed ? -1 : 1;
        return ((items[b].area || 0) - (items[a].area || 0)) || (a - b);
    });
    for (i = 0; i < items.length; i++) items[i].least = o.minOnDistrict;
    for (i = 0; i < order.length; i++) {
        var spot;
        if (items[order[i]].fixed) { sel = items[order[i]]; spot = placeSelected(sel); }
        else spot = findSpot(items[order[i]], placed);
        if (spot) put(order[i], spot);
    }
    // Level 0 is full size, 1 halfway to the smallest size, 2 the smallest.
    for (level = 0; level < 3; level++) for (var round = 0, again = true; round < 3 && again; round++) {
        again = false;
        for (i = 0; i < order.length; i++) {
            var left = items[order[i]];
            if (out[order[i]].where !== 'hidden') continue;
            if (makeRoom(order[i])) { again = true; continue; }
            if (!left.range || !o.minOnRange || left.least === o.minOnRange) continue;
            left.least = o.minOnRange;
            left.seen = null;
            if (makeRoom(order[i])) again = true;
        }
    }
    return out;

    /**
     * Records a label's position.
     *
     * @param {number} idx - the label's index
     * @param {Object} s - its spot, from findSpot or placeSelected
     */
    function put(idx, s) {
        out[idx] = { x: s.x, y: s.y, where: s.where, leader: null };
        if (s.alt !== undefined) out[idx].alt = s.alt;
        if (s.scale < 1) out[idx].scale = s.scale;
        placed.push({ x: s.x, y: s.y, hw: s.hw, hh: s.hh, idx: idx });
    }
    /**
     * Tests whether a box is inside the area for labels.
     *
     * @param {number} cx - box center x
     * @param {number} cy - box center y
     * @param {number} hw - half its width
     * @param {number} hh - half its height
     * @returns {boolean} true if it is
     */
    function within(cx, cy, hw, hh) {
        var b = o.bounds;
        return !b || (cx - hw >= b.minX && cx + hw <= b.maxX && cy - hh >= b.minY && cy + hh <= b.maxY);
    }
    /**
     * Lists the labels and obstacles that a box would overlap.
     *
     * @param {number} cx - box center x
     * @param {number} cy - box center y
     * @param {number} hw - half its width
     * @param {number} hh - half its height
     * @param {Box[]} boxes - the boxes to test
     * @returns {Box[]} the ones it overlaps
     */
    function overlapping(cx, cy, hw, hh, boxes) {
        var r = [];
        for (var k = 0; k < boxes.length; k++) {
            var q = boxes[k];
            if (Math.abs(cx - q.x) < hw + q.hw + gap && Math.abs(cy - q.y) < hh + q.hh + gap) r.push(q);
        }
        return r;
    }
    /**
     * Tests whether enough of a box is on a district.
     *
     * @param {number} cx - box center x
     * @param {number} cy - box center y
     * @param {number} hw - half its width
     * @param {number} hh - half its height
     * @param {Rings} rings - the district's outlines
     * @param {number} least - the share needed, 0 to 1
     * @returns {boolean} true if at least that share is
     */
    function enoughOn(cx, cy, hw, hh, rings, least) {
        var n = 0, need = least * 45, left = 45;   // 9 x 5 test points
        for (var a = -4; a <= 4; a++) for (var b = -2; b <= 2; b++) {
            if (insideRings(cx + hw * a / 4.5, cy + hh * b / 2.5, rings)) n++;
            left--;
            if (n >= need) return true;
            if (n + left < need) return false;
        }
        return n >= need;
    }
    /**
     * Gets the versions a label may use at the current level: largest text first, then fewest
     * lines. The selected label stays at full size.
     *
     * @param {LabelItem} it - the label
     * @returns {Object[]} its versions: { w, h, alt, scale }
     */
    function versions(it) {
        if (!it.sized) {
            var base = it.alts && it.alts.length ? it.alts : [{ w: it.w, h: it.h }], least = it.fixed ? 1 : it.minScale || 1;
            var steps = least < 1 ? [1, Math.round(500 * (1 + least)) / 1000, least] : [1];
            it.sized = [];
            for (var n = 0, all = []; n < steps.length; n++) {
                for (var a = 0; a < base.length; a++)
                    all.push({ w: base[a].w * steps[n], h: base[a].h * steps[n], alt: it.alts ? a : undefined, scale: steps[n] });
                it.sized.push(all.slice(0));
            }
        }
        return it.sized[Math.min(level, it.sized.length - 1)];
    }
    /**
     * Lists spots on a label's district, nearest its label point first, preferring sideways
     * moves. Worked out once.
     *
     * @param {LabelItem} it - the label
     * @returns {Array.<number[]>} spots as [x, y, weighted squared distance]
     */
    function districtSpots(it) {
        if (it.grid) return it.grid;
        var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, r, q, pts = [[it.x, it.y, -1]];
        for (r = 0; r < it.rings.length; r++) for (q = 0; q < it.rings[r].length; q++) {
            var v = it.rings[r][q];
            x0 = Math.min(x0, v[0]); x1 = Math.max(x1, v[0]); y0 = Math.min(y0, v[1]); y1 = Math.max(y1, v[1]);
        }
        var st = Math.max(it.h / 6, Math.max(x1 - x0, y1 - y0) / 30);
        for (var cx = x0; cx <= x1; cx += st) for (var cy = y0; cy <= y1; cy += st) {
            if (!insideRings(cx, cy, it.rings)) continue;
            var dx = cx - it.x, dy = (cy - it.y) * vw;
            pts.push([cx, cy, dx * dx + dy * dy]);
        }
        pts.sort(function (a, b) { return a[2] - b[2]; });
        return (it.grid = pts);
    }
    /**
     * Tests whether a label may sit at a spot, apart from the other labels: inside the area for
     * labels, enough of it on its own district, and clear of the dot and the selected district.
     *
     * @param {LabelItem} it - the label
     * @param {number} cx - spot x
     * @param {number} cy - spot y
     * @param {number} hw - half the label's width
     * @param {number} hh - half its height
     * @returns {boolean} true if it may
     */
    function allowed(it, cx, cy, hw, hh) {
        if (!within(cx, cy, hw, hh) || (o.obstacles && overlapping(cx, cy, hw, hh, o.obstacles).length)) return false;
        if (!enoughOn(cx, cy, hw, hh, it.rings, it.least)) return false;
        return !sel || sel === it || sel.callout || !rectTouchesRings(cx, cy, hw, hh, sel.rings);
    }
    /**
     * Gets one of a label's spots. The first is its label point, so the full list is only worked
     * out for labels that have to move.
     *
     * @param {LabelItem} it - the label
     * @param {number} s - the spot's index
     * @returns {number[]|undefined} [x, y, ...], or undefined past the last spot
     */
    function spotAt(it, s) { return s === 0 ? [it.x, it.y] : districtSpots(it)[s]; }
    /**
     * Remembers what is known about one of a label's spots, because the same spots are tried
     * many times while neighbors are moved.
     *
     * @param {LabelItem} it - the label
     * @param {number} v - the version's index
     * @param {number} s - the spot's index in districtSpots
     * @returns {Object} { ok: may the label sit here, fits: is it wholly on its district }; fits is
     *   filled in by fitsAt
     */
    function known(it, v, s) {
        if (!it.seen) it.seen = {};
        var key = v + ':' + s;
        if (!it.seen[key]) {
            var p = spotAt(it, s), q = versions(it)[v];
            it.seen[key] = { ok: allowed(it, p[0], p[1], q.w / 2, q.h / 2) };
        }
        return it.seen[key];
    }
    /**
     * Tests whether a label fits wholly on its district at one of its spots.
     *
     * @param {LabelItem} it - the label
     * @param {number} v - the version's index
     * @param {number} s - the spot's index in districtSpots
     * @returns {boolean} true if it fits
     */
    function fitsAt(it, v, s) {
        var k = known(it, v, s), p = spotAt(it, s), q = versions(it)[v];
        if (k.fits === undefined) k.fits = rectFits(p[0], p[1], q.w / 2, q.h / 2, it.rings);
        return k.fits;
    }
    /**
     * Finds a label's best spot on its own district: its label point, then the nearest spot
     * where it fits, then the nearest where enough of it is on the district.
     *
     * @param {LabelItem} it - the label
     * @param {Box[]} boxes - the labels to keep clear of
     * @returns {Object|null} { x, y, hw, hh, where, alt, scale }, or null if there is none
     */
    function findSpot(it, boxes) {
        var vs = versions(it), p;
        for (var v = 0; v < vs.length; v++) {
            var hw = vs[v].w / 2, hh = vs[v].h / 2, partly = null;
            for (var s = 0; (p = spotAt(it, s)); s++) {
                var cx = p[0], cy = p[1];
                if (overlapping(cx, cy, hw, hh, boxes).length || !known(it, v, s).ok) continue;
                var r = { x: cx, y: cy, hw: hw, hh: hh, where: s === 0 ? 'pole' : 'boundary', alt: vs[v].alt, scale: vs[v].scale };
                if (s === 0) return r;
                if (fitsAt(it, v, s)) { r.where = 'inside'; return r; }
                if (!partly) partly = r;
            }
            if (partly) return partly;
        }
        return null;
    }
    /**
     * Tries to show a hidden label by moving up to three neighbors within their own districts.
     *
     * @param {number} idx - the hidden label's index
     * @returns {boolean} true if it worked
     */
    function makeRoom(idx) {
        var it = items[idx], spots = districtSpots(it), vs = versions(it), limit = Math.min(spots.length, 60);
        for (var v = 0; v < vs.length; v++) for (var s = 0; s < limit; s++) {
            var hw = vs[v].w / 2, hh = vs[v].h / 2, cx = spots[s][0], cy = spots[s][1];
            var hit = overlapping(cx, cy, hw, hh, placed), k, ok = hit.length <= 3;
            for (k = 0; k < hit.length && ok; k++) if (items[hit[k].idx].fixed) ok = false;
            if (!ok || !known(it, v, s).ok) continue;
            // Lift the neighbors, set this label down, then find each neighbor a new spot.
            var boxes = [], moves = [];
            for (k = 0; k < placed.length; k++) {
                var lifted = false;
                for (var h = 0; h < hit.length; h++) if (hit[h] === placed[k]) lifted = true;
                if (!lifted) boxes.push(placed[k]);
            }
            boxes.push({ x: cx, y: cy, hw: hw, hh: hh, idx: idx });
            for (k = 0; k < hit.length && ok; k++) {
                var m = findSpot(items[hit[k].idx], boxes);
                if (m) { m.idx = hit[k].idx; moves.push(m); boxes.push(m); } else ok = false;
            }
            if (!ok) continue;
            var me = { x: cx, y: cy, hw: hw, hh: hh, where: s === 0 ? 'pole' : (fitsAt(it, v, s) ? 'inside' : 'boundary'), alt: vs[v].alt, scale: vs[v].scale };
            var keep = [];
            for (k = 0; k < boxes.length; k++) {
                var mine = boxes[k].idx === idx;
                for (h = 0; h < moves.length; h++) if (boxes[k] === moves[h]) mine = true;
                if (!mine) keep.push(boxes[k]);
            }
            placed = keep;
            put(idx, me);
            for (h = 0; h < moves.length; h++) put(moves[h].idx, moves[h]);
            return true;
        }
        return false;
    }
    /**
     * Finds the selected label's spot. It is always given one.
     *
     * @param {LabelItem} it - the selected label
     * @returns {Object} { x, y, hw, hh, where, alt }
     */
    function placeSelected(it) {
        var vs = versions(it), v, s, hw, hh, r, spots;
        if (!it.callout) {
            spots = districtSpots(it);
            for (v = 0; v < vs.length; v++) for (s = 0; s < spots.length; s++) {
                hw = vs[v].w / 2; hh = vs[v].h / 2;
                if (within(spots[s][0], spots[s][1], hw, hh) && rectFits(spots[s][0], spots[s][1], hw, hh, it.rings)) return made(spots[s][0], spots[s][1], v, s === 0 ? 'pole' : 'inside');
            }
            for (v = 0; v < vs.length; v++)
                if (vs[v].w * vs[v].h <= it.area / 2 && within(it.x, it.y, vs[v].w / 2, vs[v].h / 2)) return made(it.x, it.y, v, 'pole');
        }
        // Beside the district or its dot: the closest spot, counting a blank area as one line
        // of text closer, and each other label's point it covers as a quarter line farther.
        var dot = it.callout && o.obstacles && o.obstacles.length ? o.obstacles[0] : null, edge = [], k, q;
        if (dot) edge.push([dot.x, dot.y]);
        else for (k = 0; k < it.rings.length; k++) {
            var every = Math.max(1, Math.floor(it.rings[k].length / 150));
            for (q = 0; q < it.rings[k].length; q += every) edge.push(it.rings[k][q]);
        }
        var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (k = 0; k < edge.length; k++) {
            x0 = Math.min(x0, edge[k][0]); x1 = Math.max(x1, edge[k][0]); y0 = Math.min(y0, edge[k][1]); y1 = Math.max(y1, edge[k][1]);
        }
        hw = vs[0].w / 2; hh = vs[0].h / 2;
        var pad = dot ? dot.hw : 0, line = vs[0].h, least = pad + Math.max(gap, line / 8), st = line / 5, best = null, bestScore = Infinity;
        for (var cx = x0 - hw - 2 * line - pad; cx <= x1 + hw + 2 * line + pad; cx += st) {
            for (var cy = y0 - hh - 2 * line - pad; cy <= y1 + hh + 2 * line + pad; cy += st) {
                if (!within(cx, cy, hw, hh)) continue;
                var d = Infinity;
                for (k = 0; k < edge.length; k++) {
                    var ex = Math.max(0, Math.abs(edge[k][0] - cx) - hw), ey = Math.max(0, Math.abs(edge[k][1] - cy) - hh);
                    d = Math.min(d, Math.sqrt(ex * ex + ey * ey));
                }
                if (d < least) continue;
                // Among equally close spots, one level with the district reads best.
                var score = d + 0.3 * Math.max(0, Math.abs(cy - it.y) - (y1 - y0) / 2);
                if (score >= bestScore + line / 4) continue;
                for (k = 0; k < items.length; k++)
                    if (items[k] !== it && Math.abs(items[k].x - cx) < hw && Math.abs(items[k].y - cy) < hh) score += line / 4;
                if (score >= bestScore) continue;
                if (!dot && rectTouchesRings(cx, cy, hw, hh, it.rings)) continue;
                if (overDistricts(cx, cy, hw, hh, it)) score += line;
                if (score < bestScore) { best = [cx, cy]; bestScore = score; }
            }
        }
        if (best) return made(best[0], best[1], 0, 'beside');
        // No spot beside it: its label point, moved in from the margin if it has to be.
        var b = o.bounds, fx = it.x, fy = it.y;
        if (b) { fx = Math.max(b.minX + hw, Math.min(b.maxX - hw, fx)); fy = Math.max(b.minY + hh, Math.min(b.maxY - hh, fy)); }
        return made(fx, fy, 0, fx === it.x && fy === it.y ? 'pole' : 'boundary');

        /**
         * Makes a spot from a position and a version.
         *
         * @param {number} x - center x
         * @param {number} y - center y
         * @param {number} n - the version's index
         * @param {string} where - what kind of spot it is
         * @returns {Object} { x, y, hw, hh, where, alt }
         */
        function made(x, y, n, where) {
            r = { x: x, y: y, hw: vs[n].w / 2, hh: vs[n].h / 2, where: where };
            if (it.alts) r.alt = n;
            return r;
        }
    }
    /**
     * Tests whether a box covers part of any drawn district except one.
     *
     * @param {number} cx - box center x
     * @param {number} cy - box center y
     * @param {number} hw - half its width
     * @param {number} hh - half its height
     * @param {LabelItem} but - the label whose district doesn't count
     * @returns {boolean} true if it does
     */
    function overDistricts(cx, cy, hw, hh, but) {
        for (var k = 0; k < items.length; k++)
            if (items[k] !== but && (insideRings(cx, cy, items[k].rings) || rectTouchesRings(cx, cy, hw, hh, items[k].rings))) return true;
        return false;
    }
}
// ============================================================================
// Building the exported SVG
// ============================================================================

/**
 * Makes the name that ties a path to its label and leader, such as "geoid-0646" or
 * "range-28-39-41-47".
 *
 * The key that ties a path to its label(s) and leader line: used as a class in
 * the CSS export and as the item name in Illustrator. "geoid-0646" for a
 * district, "range-28-39-41-47" for a range (from its original NAMELSAD).
 *
 * @param {Shape} shape - an SVG shape
 * @returns {string} the key
 */
function parentKey(shape) {
    if (shape.geoid !== null && shape.geoid !== undefined) return 'geoid-' + String(shape.geoid).replace(/[^A-Za-z0-9_-]/g, '_');
    return 'range-' + String(shape.attr || '').replace(/[^0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/**
 * Escapes the characters that have a meaning in XML.
 *
 * @param {string} s - any text
 * @returns {string} text that is safe in an element or attribute
 */
function escapeXml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Formats a number for the SVG, with at most two decimals.
 *
 * @param {number} v - the number
 * @returns {string} the text
 */
function fmt(v) { return String(Math.round(v * 100) / 100); }

/**
 * Finds the area an exported file shows: everything drawn, plus the same blank margin on every
 * side. Labels can sit outside the map, so they count too.
 *
 * @param {Object} box - the map's bounds: { minX, minY, maxX, maxY }
 * @param {Box[]} boxes - the boxes of everything else drawn, in the same units
 * @param {number} margin - the margin's width, as a share of the drawing's longer side
 * @returns {Object} the area: { minX, minY, maxX, maxY }
 */
function marginFrame(box, boxes, margin) {
    var f = { minX: box.minX, minY: box.minY, maxX: box.maxX, maxY: box.maxY };
    for (var i = 0; i < boxes.length; i++) {
        var b = boxes[i];
        f.minX = Math.min(f.minX, b.x - b.hw); f.maxX = Math.max(f.maxX, b.x + b.hw);
        f.minY = Math.min(f.minY, b.y - b.hh); f.maxY = Math.max(f.maxY, b.y + b.hh);
    }
    var m = Math.max(0, margin) * Math.max(f.maxX - f.minX, f.maxY - f.minY);
    return { minX: f.minX - m, minY: f.minY - m, maxX: f.maxX + m, maxY: f.maxY + m };
}

/**
 * Widens or heightens an area around its center until it has a given shape.
 *
 * @param {Object} f - the area: { minX, minY, maxX, maxY }
 * @param {Object} size - the shape wanted: { width, height }, in any unit
 * @returns {Object} the area, as large as before or larger
 */
function expandToShape(f, size) {
    var w = f.maxX - f.minX, h = f.maxY - f.minY, ratio = size.width / size.height;
    var dx = Math.max(0, h * ratio - w) / 2, dy = Math.max(0, w / ratio - h) / 2;
    return { minX: f.minX - dx, minY: f.minY - dy, maxX: f.maxX + dx, maxY: f.maxY + dy };
}

/**
 * Works out where labels may go: inside the map's outer edges or, when the canvas is expanded
 * (MyCD), anywhere on it outside its margin.
 *
 * @param {Object} box - the map's bounds: { minX, minY, maxX, maxY }
 * @param {number} margin - the blank margin, as a share of the map's longer side
 * @param {Object|null} canvas - the canvas's shape { width, height }, or null if not expanded
 * @returns {Object} the area for labels: { minX, minY, maxX, maxY }
 */
function labelArea(box, margin, canvas) {
    if (!canvas) return box;
    var f = expandToShape(marginFrame(box, [], margin), canvas);
    var m = margin * Math.max(box.maxX - box.minX, box.maxY - box.minY);
    return { minX: f.minX + m, minY: f.minY + m, maxX: f.maxX - m, maxY: f.maxY - m };
}

/**
 * Works out the area an exported file shows: everything drawn plus the blank margin and, when
 * the canvas is expanded (MyCD), extra empty space that gives it the canvas's shape.
 *
 * @param {Object} box - the map's bounds: { minX, minY, maxX, maxY }
 * @param {Box[]} boxes - everything else drawn
 * @param {number} margin - the blank margin, as a share of the drawing's longer side
 * @param {Object|null} canvas - the canvas's shape { width, height }, or null if not expanded
 * @returns {Object} the area: { minX, minY, maxX, maxY }
 */
function exportFrame(box, boxes, margin, canvas) {
    if (!canvas) return marginFrame(box, boxes, margin);
    var area = labelArea(box, margin, canvas), all = marginFrame(box, boxes, 0);
    // Border lines reach slightly past the map's edges; they don't make the canvas larger.
    var slack = 0.01 * Math.max(box.maxX - box.minX, box.maxY - box.minY);
    var fits = all.minX >= area.minX - slack && all.maxX <= area.maxX + slack &&
        all.minY >= area.minY - slack && all.maxY <= area.maxY + slack;
    return expandToShape(marginFrame(fits ? box : all, [], margin), canvas);
}
/**
 * Builds the whole exported SVG: districts, leader lines, marker, labels and optional pole
 * dots, styled only through classes. Its size is in points, the same as the map in
 * Illustrator, with y running down.
 *
 * @param {ExportData} o - the drawing's contents
 * @returns {string} the SVG file's text
 */
function buildClassedSvg(o) {
    var s = o.scale, b = o.box, f = o.frame || b, out = [], i, j, k;
    /**
     * Converts a source x coordinate to the exported SVG.
     *
     * @param {number} x - x in SVG units
     * @returns {string} x in points, formatted
     */
    function X(x) { return fmt((x - b.minX) * s); }
    /**
     * Converts a source y coordinate to the exported SVG.
     *
     * @param {number} y - y in SVG units
     * @returns {string} y in points, formatted
     */
    function Y(y) { return fmt((y - b.minY) * s); }
    /**
     * Writes an element's data-geoid and data-name attributes, if it has those values.
     *
     * @param {Object} it - an item with geoid and name
     * @returns {string} the attributes, or ''
     */
    function dataAttrs(it) {
        return (it.geoid ? ' data-geoid="' + escapeXml(it.geoid) + '"' : '') + (it.name ? ' data-name="' + escapeXml(it.name) + '"' : '');
    }
    out.push('<?xml version="1.0" encoding="UTF-8"?>');
    // No fixed width/height: the viewBox sets the drawing's coordinates (points)
    // and the SVG scales to its container, centered, without distortion. The map's top
    // left corner is 0,0, so a margin starts at negative coordinates.
    out.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + X(f.minX) + ' ' + Y(f.minY) + ' ' + fmt((f.maxX - f.minX) * s) + ' ' + fmt((f.maxY - f.minY) * s) + '" preserveAspectRatio="xMidYMid meet">');
    if (o.title) out.push('  <title>' + escapeXml(o.title) + '</title>');
    out.push('  <style>\n    ' + buildCss(o.css) + '\n  </style>');
    out.push('  <g id="districts">');
    for (i = 0; i < o.paths.length; i++) {
        var p = o.paths[i], d = '';
        for (j = 0; j < p.rings.length; j++) {
            var ring = p.rings[j];
            for (k = 0; k < ring.length; k++) d += (k ? 'L' : 'M') + X(ring[k][0]) + ',' + Y(ring[k][1]);
            d += 'Z';
        }
        // SVG can't align a border to the inside, so the path is clipped to its own shape:
        // of a border twice as wide, the inner half is left.
        var clip = p.inside ? 'inside-' + String(p.geoid).replace(/[^\w\-]/g, '_') : '';
        if (clip) out.push('    <clipPath id="' + clip + '"><path d="' + d + '"/></clipPath>');
        out.push('    <path class="' + p.classes + '"' + dataAttrs(p) + (clip ? ' clip-path="url(#' + clip + ')"' : '') + ' d="' + d + '"/>');
    }
    out.push('  </g>');
    if (o.leaders && o.leaders.length) {
        // Leader lines: from a shifted label's box to its path's pole, below the labels.
        out.push('  <g id="leaders">');
        for (i = 0; i < o.leaders.length; i++) {
            var ld = o.leaders[i];
            out.push('    <line class="' + ld.classes + '" x1="' + X(ld.x1) + '" y1="' + Y(ld.y1) + '" x2="' + X(ld.x2) + '" y2="' + Y(ld.y2) + '"/>');
            if (ld.arrow) {
                var tips = [];
                for (j = 0; j < ld.arrow.length; j++) tips.push(X(ld.arrow[j][0]) + ',' + Y(ld.arrow[j][1]));
                out.push('    <polygon class="' + ld.classes.replace(/^leader leader-\d/, 'arrow') + '" points="' + tips.join(' ') + '"/>');
            }
        }
        out.push('  </g>');
    }
    if (o.markers && o.markers.length) {
        // Dot marking a selected district that sits inside a range (its path isn't
        // drawn); its leader runs from the dot's center to the label.
        out.push('  <g id="markers">');
        for (i = 0; i < o.markers.length; i++) {
            var mk = o.markers[i];
            out.push('    <circle class="' + mk.classes + '"' + dataAttrs(mk) + ' cx="' + X(mk.x) + '" cy="' + Y(mk.y) + '" r="' + fmt(mk.r) + '"/>');
        }
        out.push('  </g>');
    }
    out.push('  <g id="labels">');
    for (i = 0; i < o.labels.length; i++) {
        var l = o.labels[i], x = X(l.x), y = Y(l.y);
        if (l.lines.length === 1) {
            out.push('    <text class="' + l.classes + '"' + dataAttrs(l) + ' x="' + x + '" y="' + y + '">' + escapeXml(l.lines[0]) + '</text>');
        } else {
            // Lines centered on the pole, 1.2em apart.
            var t = '    <text class="' + l.classes + '"' + dataAttrs(l) + ' x="' + x + '" y="' + y + '">';
            for (j = 0; j < l.lines.length; j++) {
                var dy = j === 0 ? -(l.lines.length - 1) * 0.6 : 1.2;
                t += '<tspan x="' + x + '" dy="' + fmt(dy) + 'em">' + escapeXml(l.lines[j]) + '</tspan>';
            }
            out.push(t + '</text>');
        }
    }
    out.push('  </g>');
    if (o.dots && o.dots.length) {
        out.push('  <g id="poles">');
        for (i = 0; i < o.dots.length; i++) out.push('    <circle class="pole" cx="' + X(o.dots[i].x) + '" cy="' + Y(o.dots[i].y) + '" r="' + fmt(o.dots[i].r) + '"/>');
        out.push('  </g>');
    }
    out.push('</svg>');
    return out.join('\n');
}

// ============================================================================
// Running in Illustrator
// ============================================================================

    if (app.documents.length === 0) { alert('Open the SVG in Illustrator first.'); return; }
    // Timing for the summary (see markTime); set first, as the helpers use them.
    var runStart = new Date().getTime(), timeMarks = [], timeLast = runStart, redrawCount = 0, dialogSeconds = 0;
    var doc = app.activeDocument;
    var auto = !!(preset && preset.automated);
    /**
     * Reports a problem that ends the run.
     *
     * A problem that ends the run: an alert, or (automated) an error for the driver.
     *
     * @param {string} msg - the message
     * @throws {Object} { polylabelAbort, message } in an automated run, instead of showing an
     *   alert
     */
    function say(msg) {
        if (auto) throw { polylabelAbort: true, message: msg };
        alert(msg);
    }
    var LAYER_PREFIX = 'Polylabel';
    var OUTLINE_PREFIX = 'Polylabel outline ';   // name of the group that draws the selected district's outline
    var COPY_PREFIX = 'Polylabel selected ';   // name of a district copied out of a range
    var RANGE_CUT_PREFIX = 'Polylabel range cut ';         // range path minus that district
    var RANGE_BACKUP_PREFIX = 'Polylabel range original '; // hidden untouched range path
    var SNAPSHOT_LAYER = LAYER_PREFIX + ' original art (do not edit)';

    // Before anything else: put the document back the way the SVG opened (the
    // first run keeps a hidden copy of it), so every run starts from the same state.
    var restoreNote = '';
    var restored = false;
    try { restored = restoreOrSnapshot(); }
    catch (eSnap) {
        if (auto) say('Could not restore the original art (' + eSnap.message + ').');
        if (!confirm('Could not restore the original art (' + eSnap.message + ').\n\nContinue on the document as it is?')) return;
    }

    if (preset && preset.restoreOnly) {
        if (!restored) say('The hidden copy of the original art is missing.');
        removeScriptLayers(null);   // the hidden copy too: the document is as it was
        return;
    }

    // Art whose bounds define where the SVG sits in the document. After a restore
    // the old selection points at art that was replaced, so it is not used.
    var sel = restored ? null : doc.selection;
    var hasSelection = !!(sel && sel.length > 0 && !sel.typename); // a TextRange has .typename
    var selItems = [];
    if (hasSelection) for (var s = 0; s < sel.length; s++) selItems.push(sel[s]);

    var defaultSvg = '';
    try { if (/\.svg$/i.test(doc.fullName.fsName)) defaultSvg = doc.fullName.fsName; } catch (e0) {}

    markTime('restore');
    var dlgStart = new Date().getTime();
    var opts = preset ? preset : showDialog(defaultSvg, hasSelection);
    skipTime(dlgStart);
    if (!opts) return;
    if (!preset && opts.automate) return { automate: opts };

    // An automated batch reads and parses the SVG once and shares the result
    // (opts.cache): parsing it again for every entry gets slower each time, as
    // Illustrator's script engine fills up with objects. Runs only read the shapes.
    var allShapes = opts.cache ? opts.cache.shapes : null;
    if (!allShapes) {
        var svgFile = new File(opts.svgPath);
        svgFile.encoding = 'UTF-8';
        if (!svgFile.open('r')) { say('Could not open\n' + opts.svgPath); return; }
        var svgText = svgFile.read();
        svgFile.close();
        markTime('setup: read SVG');
        allShapes = readSvgPaths(svgText, opts.attr, opts.geoidAttr);
        if (opts.cache) opts.cache.shapes = allShapes;
    }
    if (allShapes.length === 0) { say('No <path> elements found in the SVG.'); return; }

    // Combined file (map group + hidden full group), or a single group.
    var split = splitShapes(allShapes, range_group_suffix);
    markTime('parse SVG');
    var shapes = split.map.slice(0);
    var aiRangeGroup = null, aiHiddenGroup = null;
    if (split.rangeGroupId) {
        aiRangeGroup = findGroup(split.rangeGroupId, split.map.length, null);
        if (!aiRangeGroup) {
            say('Could not find the map group "' + split.rangeGroupId + '" (' + split.map.length +
                ' shapes) in this document, by name or by shape count.\n\nGroups and layers found:\n' +
                containerNames() + '\n\nOpen the combined SVG itself in Illustrator and run the script on it, ' +
                'or rename the map group or layer to "' + split.rangeGroupId + '".');
            return;
        }
        if (split.hiddenGroupId) aiHiddenGroup = findGroup(split.hiddenGroupId, split.hidden.length, aiRangeGroup);
        if (aiHiddenGroup) setContainerHidden(aiHiddenGroup, true);
        // Undo an earlier run: remove its district copy and cut range path, and
        // bring back the untouched range path it kept hidden.
        var stale = [];
        findNamed(aiRangeGroup, COPY_PREFIX, stale);
        findNamed(aiRangeGroup, RANGE_CUT_PREFIX, stale);
        for (var oi = 0; oi < stale.length; oi++) stale[oi].remove();
        var backups = [];
        findNamed(aiRangeGroup, RANGE_BACKUP_PREFIX, backups);
        for (var bi = 0; bi < backups.length; bi++) {
            backups[bi].hidden = false;
            backups[bi].name = backups[bi].name.substr(RANGE_BACKUP_PREFIX.length);
        }
    }

    markTime('find groups');
    // Art whose bounds define where the map sits in the document.
    var artItems = selItems.length ? selItems : [];
    if (!artItems.length && aiRangeGroup) {
        if (aiRangeGroup.typename === 'Layer') collectShapes([aiRangeGroup], artItems);
        else artItems = [aiRangeGroup];
    }
    if (artItems.length === 0) collectLayerItems(doc.layers, artItems);
    if (artItems.length === 0) { say('No map art found in the document.'); return; }

    // The selected district: on the map, inside a range (copy it from the hidden
    // group), or missing.
    var selInfo = opts.geoid === null ? null : findSelected(split, opts.geoid);
    if (selInfo && selInfo.fromHidden) shapes.push(selInfo.shape);

    // Fit SVG space onto the art: uniform scale, y flipped (SVG y runs down,
    // Illustrator's scripting y runs up).
    var sb = svgBounds(split.map);
    var ab = artBounds(artItems); // [left, top, right, bottom]
    markTime('map bounds');
    var scaleX = (ab[2] - ab[0]) / (sb.maxX - sb.minX);
    var scaleY = (ab[1] - ab[3]) / (sb.maxY - sb.minY);
    if (Math.abs(scaleX / scaleY - 1) > 0.01) {
        if (auto) say('The art in the document has a different shape from the SVG\'s paths, so labels would land in the wrong places. Run once without Automate to check.');
        if (!confirm('The art in the document has a different shape from the SVG\'s paths ' +
            '(width/height ratio differs by ' + Math.round(Math.abs(scaleX / scaleY - 1) * 1000) / 10 + '%).\n\n' +
            'Labels may land in the wrong places. If the document has other art (a frame, legend, ' +
            'earlier labels), cancel, select only the map shapes and run again.\n\nContinue anyway?')) return;
    }
    var scale = (scaleX + scaleY) / 2;
    /**
     * Converts an SVG point to a point in the document.
     *
     * @param {number} x - x in SVG units
     * @param {number} y - y in SVG units
     * @returns {Point} the point, in points
     */
    function toAI(x, y) { return [ab[0] + (x - sb.minX) * scale, ab[1] - (y - sb.minY) * scale]; }

    var black = new RGBColor(); black.red = 0; black.green = 0; black.blue = 0;

    // Styles from the Styling section.
    var autoWidths = autoStrokeWidths(ab[2] - ab[0]);
    // 'auto' font size, dot size and precision, from the map's width.
    var autoSizes = autoLabelSizes(ab[2] - ab[0], opts.hideLabels);
    opts.fontSize = sizeFrom(opts.fontSize, autoSizes.font) * opts.fontScale;
    var fontRaised = 0;   // MyCD: the size in pixels it would have been, if it was too small
    if (opts.hideLabels) {
        var mycdFrame = exportFrame(sb, [], export_margin, opts.canvas);
        var ptPerPx = (mycdFrame.maxX - mycdFrame.minX) * scale / opts.canvas.width;
        autoWidths.sel = Math.round(mycd_outline_px * ptPerPx * 100) / 100;
        var enough = mycdFontSize(opts.fontSize, ptPerPx);
        if (enough > opts.fontSize) { fontRaised = opts.fontSize / ptPerPx; opts.fontSize = Math.ceil(enough * 2) / 2; }
    }
    opts.dotSize = sizeFrom(opts.dotSize, autoSizes.dot);
    opts.precision = sizeFrom(opts.precision, autoSizes.precision);
    var outlineInside = selected_path_stroke_align === 'inside';
    var selectedStroke = selected_path_stroke_color === 'auto' ? selected_label_fill : selected_path_stroke_color;
    var style;
    try { style = {
        def: {
            label: rgb(default_label_fill),
            fill: rgb(default_path_fill),
            stroke: rgb(default_path_stroke_color),
            width: strokeWidthFrom(default_path_stroke_width, autoWidths.def)
        },
        sel: {
            label: rgb(selected_label_fill),
            fill: rgb(selected_path_fill),
            stroke: rgb(selectedStroke),
            width: strokeWidthFrom(selected_path_stroke_width, autoWidths.sel)
        }
    }; } catch (eStyle) { say('Check the Styling section near the top of the script.\n' + eStyle.message); return; }
    /**
     * Gets a label point method's name, for the summary.
     *
     * @param {string} id - the method's id in LABEL_POINT_METHODS
     * @returns {string} its name in the setup screen
     */
    function pointMethodText(id) {
        for (var m = 0; m < LABEL_POINT_METHODS.length; m++) if (LABEL_POINT_METHODS[m].id === id) return LABEL_POINT_METHODS[m].text;
        return LABEL_POINT_METHODS[0].text;
    }
    /**
     * Tests whether a shape is the selected district.
     *
     * @param {Shape} shape - an SVG shape
     * @returns {boolean} true if it is
     */
    function isSelected(shape) { return opts.geoid !== null && shape.geoid !== null && shape.geoid === opts.geoid; }

    // Color the map paths. Each SVG <path> came in as one path or compound path;
    // they're paired up by matching bounds.
    var styledPaths = 0, unmatchedPaths = 0, selectedFound = false;
    var tol = Math.max(ab[2] - ab[0], ab[1] - ab[3]) * 0.005;
    var aiOfShape = [];   // document item for each map shape, by index in split.map
    var shapeBounds = [];
    for (var sbI = 0; sbI < split.map.length; sbI++) shapeBounds.push(docBoundsOf(split.map[sbI]));
    var leaves = [];
    collectShapes(artItems, leaves);
    var selectedItems = [], outlineCentered = false;
    for (var li = 0; li < leaves.length; li++) {
        var idx = matchShape(leaves[li].geometricBounds, shapeBounds, tol);
        if (idx < 0) { unmatchedPaths++; continue; }
        aiOfShape[idx] = leaves[li];
        // Parent / child: the path is named with the key its labels and leader
        // lines carry ("geoid-0646"). The next run restores the original names.
        try { leaves[li].name = parentKey(split.map[idx]); } catch (eNm) {}
        if (!opts.style) continue;
        var isSel = isSelected(split.map[idx]);
        applyPathStyle(leaves[li], isSel ? style.sel : style.def);
        if (isSel) selectedItems.push(leaves[li]);
        styledPaths++;
    }
    // Selected district on top, so its neighbors don't cover half its outline
    // and the outline is unbroken.
    for (var si = 0; si < selectedItems.length; si++) {
        selectedItems[si].zOrder(ZOrderMethod.BRINGTOFRONT);
        if (outlineInside && !insideOutline(selectedItems[si], style.sel)) outlineCentered = true;
    }
    markTime('match + color paths');

    // Selected district inside a range: its path is NOT drawn (range_selected_as_dot).
    // Its pole, from the hidden group's path, gets a dot in the selected label's
    // color, and the label sits nearby with a leader from the dot's center.
    var copyNote = '', cutRings = null;
    var callout = !!(selInfo && selInfo.fromHidden && range_selected_as_dot);
    if (callout) {
        copyNote = '\nDistrict ' + opts.geoid + ' lies inside ' +
            (selInfo.range ? 'the range "' + selInfo.range.attr + '"' : 'a range') +
            ': it is marked with a dot (its path is not drawn)' +
            (selInfo.range ? ' and removed from the range label.' : '.');
    } else if (selInfo && selInfo.fromHidden) {
        var source = null;
        if (aiHiddenGroup) {
            var hiddenLeaves = [], hiddenBounds = [];
            collectShapes([aiHiddenGroup], hiddenLeaves);
            for (var hl = 0; hl < hiddenLeaves.length; hl++) hiddenBounds.push(hiddenLeaves[hl].geometricBounds);
            var hIdx = matchShape(docBoundsOf(selInfo.shape), hiddenBounds, tol);
            if (hIdx >= 0) source = hiddenLeaves[hIdx];
        }
        if (source) {
            // Items on a hidden layer can't always be duplicated: show it for the copy.
            setContainerHidden(aiHiddenGroup, false);
            var copy;
            try { copy = source.duplicate(aiRangeGroup, ElementPlacement.PLACEATBEGINNING); }
            finally { setContainerHidden(aiHiddenGroup, true); }
            try { copy.locked = false; } catch (eL) {}
            copy.hidden = false;
            copy.name = COPY_PREFIX + opts.geoid;
            applyPathStyle(copy, style.sel);
            if (outlineInside && !insideOutline(copy, style.sel)) outlineCentered = true;
            copyNote = '\nDistrict ' + opts.geoid + ' was copied from the hidden group onto the map' +
                (selInfo.range ? ' and removed from the range label "' + selInfo.range.attr + '".' : '.');

            // Cut the copied district out of the range path it overlaps
            // (Pathfinder Minus Front), and read the result back for label placement.
            var rangeItem = selInfo.range ? aiOfShape[indexIn(split.map, selInfo.range)] : null;
            if (rangeItem) {
                var cut = subtractFront(rangeItem, copy);
                if (cut) {
                    if (opts.style) applyPathStyle(cut, style.def);
                    cutRings = itemRings(cut);
                    copyNote += '\nIt was subtracted from the range path (Minus Front); the original range ' +
                        'path is kept hidden in the same group.';
                } else {
                    copyNote += '\nIllustrator could not subtract it from the range path; use Pathfinder > ' +
                        'Minus Front by hand. Label placement still leaves its area out.';
                }
            } else if (selInfo.range) {
                copyNote += '\nThe range path was not found in the document, so nothing was subtracted.';
            }
        } else {
            copyNote = '\nDistrict ' + opts.geoid + ' is only in the hidden group, and its path could not be ' +
                'found in the document to copy; it is labeled but not drawn.';
        }
    }

    // Leader lines sit below the labels.
    var leaderLayer = newLayer(LAYER_PREFIX + ' - leaders');
    var markerLayer = callout ? newLayer(LAYER_PREFIX + ' - selected marker') : null;
    var layer1 = newLayer(LAYER_PREFIX + ' - label 1');
    var layer2 = newLayer(LAYER_PREFIX + ' - label 2');
    var dotLayer = opts.dot ? newLayer(LAYER_PREFIX + ' - poles') : null;

    // The district copied onto the map (if any), and a point inside it. With a
    // callout nothing is copied, so the range keeps its whole area.
    var copiedShape = (selInfo && selInfo.fromHidden && !callout) ? selInfo.shape : null;
    var copiedPoint = copiedShape ? labelPole(copiedShape.rings, opts.precision / scale, opts.pointMethod, opts.pointWeight) : null;

    // The callout's dot: at the selected district's pole, in the label 1 color.
    var marker = null, exportMarkers = [];
    if (callout) {
        var mPole = shapePole(selInfo.shape, selInfo.shape.rings, opts.precision / scale, opts.pointMethod, opts.pointWeight);
        var mD = Math.round(opts.fontSize * middot_size * 10) / 10;
        var mPt = toAI(mPole.x, mPole.y), mR = mD / 2;
        var mDot = markerLayer.pathItems.ellipse(mPt[1] + mR, mPt[0] - mR, mD, mD);
        mDot.stroked = false; mDot.filled = true; mDot.fillColor = style.sel.label;
        mDot.name = parentKey(selInfo.shape);
        marker = { x: mPole.x, y: mPole.y, r: mR / scale };
        exportMarkers.push({ classes: 'marker ' + parentKey(selInfo.shape), geoid: selInfo.shape.geoid,
            name: selInfo.shape.attr, x: mPole.x, y: mPole.y, r: mR });
    }

    /**
     * Gives a shape's outlines as they are on the finished map, with a copied district cut
     * out.
     *
     * The map as it is after the copy: the range path is the subtracted path read
     * back from the document. If the subtraction didn't happen, the copied
     * district's area is left out as a hole.
     *
     * @param {Shape} shape - an SVG shape
     * @returns {Rings} the outlines
     */
    function ringsAfterCopy(shape) {
        return (cutRings && selInfo && shape === selInfo.range) ? cutRings
            : placementRings(shape, copiedShape, copiedPoint);
    }

    // Classed SVG export: paths in drawing order (selected district last, on top).
    var exportPaths = [], exportSelected = [], exportLabels = [], exportDots = [];
    for (var ep = 0; ep < shapes.length; ep++) {
        var es = shapes[ep], esSel = isSelected(es);
        if (es.rings.length === 0) continue;
        if (callout && es === selInfo.shape) continue;   // shown as a dot, not a path
        (esSel ? exportSelected : exportPaths).push({
            classes: 'district' + (es.geoid === null ? ' range' : '') + (esSel ? ' selected' : '') + ' ' + parentKey(es),
            geoid: es.geoid, name: es.attr, rings: ringsAfterCopy(es), inside: esSel && outlineInside });
    }
    exportPaths = exportPaths.concat(exportSelected);

    var census = !opts.hideLabels;   // the Census map label styles; MyCD has its own rules
    // Every shape's rings and label point (found once per batch, see shapePole).
    markTime('other setup');
    var shapeRings = [], poles = [];
    for (var ps = 0; ps < shapes.length; ps++) {
        shapeRings.push(ringsAfterCopy(shapes[ps]));
        poles.push(null);
        if (shapes[ps].rings.length === 0 || shapes[ps].attr === null) continue;
        try { poles[ps] = shapePole(shapes[ps], shapeRings[ps], opts.precision / scale, opts.pointMethod, opts.pointWeight); } catch (ePole) {}
    }
    var poleReplaced = 0;
    for (var pr = 0; pr < poles.length; pr++) if (poles[pr] && (poles[pr].replaced || poles[pr].distance < 0)) poleReplaced++;
    markTime('label points');

    // An automated batch has its own progress window.
    var progress = auto ? { update: function () {}, close: function () {} } : makeProgress(shapes.length);
    var placed = 0, noAttr = 0, noMatch = 0, failed = 0, wrapped = 0, overflow = 0, boldMissing = false;
    var rangeWrapped = 0, rangeOverflow = 0, tight = 0, rangesOut = 0;
    var labelRecs = [];   // every label, for the overlap pass after this loop
    // Pass 1: create every label, plus a temporary frame for each other version
    // of its text (its wrapped forms), without letting Illustrator lay out text
    // in between: that layout (a redraw) is the slow part, so it happens once
    // for all labels below instead of once per label.
    var pendingLabels = [];
    for (var k = 0; k < shapes.length; k++) {
        if (k % 5 === 0) progress.update(k);
        try {
            var shape = shapes[k];
            if (shape.rings.length === 0) continue;
            if (shape.attr === null) { noAttr++; continue; }
            var key = parentKey(shape);
            var rings = shapeRings[k];
            var pole = poles[k] || shapePole(shape, rings, opts.precision / scale, opts.pointMethod, opts.pointWeight);
            var pt = toAI(pole.x, pole.y);
            var lrec;
            if (isSelected(shape)) {
                // Selected district: label 1, best fit. One line if it stays inside
                // the shape, otherwise group 2 on a second line, centered under group 1.
                selectedFound = true;
                var t1 = label1From(shape.attr, opts.re1, opts.trimZeros1);
                if (t1 === null) { noMatch++; continue; }
                if (census && label_1_caps) t1.first = t1.first.toUpperCase();
                var oneLine = t1.second === '' ? t1.first : t1.first + ' ' + t1.second;
                var vers1 = [[oneLine]];
                if (opts.wrap && t1.second !== '') vers1.push([t1.first, t1.second]);
                lrec = { kind: 1, layer: layer1, versions: vers1, color: style.sel.label, font: label1Font(), fixed: true,
                    callout: callout && shape === selInfo.shape,
                    exp: { classes: 'label label-1 ' + key, geoid: shape.geoid, name: shape.attr, x: pole.x, y: pole.y } };
            } else {
                // Every other district: label 2. A path with no GEOID is a range of
                // districts merged into one shape ("28-39, 41-47"): show the whole value.
                // If the selected district was pulled out of this range, drop its number.
                var exclude = (selInfo && selInfo.fromHidden && selInfo.range === shape) ? selInfo.number : null;
                var t2 = shape.geoid === null ? rangeLabel(shape.attr, exclude) : labelFrom(shape.attr, opts.re2, opts.trimZeros2);
                if (t2 === null) { noMatch++; continue; }
                var vers2 = [[t2]];
                // a range label may wrap at its commas into 2, 3, ... balanced lines
                if (shape.geoid === null && wrap_range_labels)
                    for (var nl = 2; ; nl++) { var tryLines = rangeLines(t2, nl); if (!tryLines) break; vers2.push(tryLines); }
                lrec = { kind: 2, layer: layer2, versions: vers2, color: style.def.label, font: null, fixed: false,
                    range: shape.geoid === null, away: census && range_labels_outside && shape.geoid === null,
                    exp: { classes: 'label label-2' + (shape.geoid === null ? ' range-label' : '') + ' ' + key,
                           geoid: shape.geoid, name: shape.attr, x: pole.x, y: pole.y } };
            }
            lrec.key = key; lrec.pole = pole; lrec.rings = rings; lrec.pt = pt;
            lrec.size = census ? labelShare(lrec.fixed, !!lrec.range, lrec.fixed || lrec.range ? 0 : shapeRoom(shape, rings, opts.precision / scale), opts.fontSize / scale) : 1;
            if (lrec.size === label_tight_scale && lrec.size < 1) tight++;
            lrec.frames = [];
            for (var vi = 0; vi < lrec.versions.length; vi++)
                lrec.frames.push(newLabelFrame(lrec.layer, lrec.versions[vi].join('\r'), opts.fontSize * lrec.size, lrec.color, lrec.font));
            lrec.tf = lrec.frames[0];
            lrec.tf.name = key;
            pendingLabels.push(lrec);
            if (dotLayer) exportDots.push({ x: pole.x, y: pole.y, r: opts.dotSize / 2 });
            if (dotLayer) {
                var rr = opts.dotSize / 2;
                var dot = dotLayer.pathItems.ellipse(pt[1] + rr, pt[0] - rr, rr * 2, rr * 2);
                dot.stroked = false; dot.filled = true; dot.fillColor = black;
                dot.name = key;
            }
            placed++;
        } catch (e) {
            failed++;
        }
    }
    progress.close();

    // Pass 2: lay out all text once, measure every version, keep the best one.
    markTime('create labels');
    redraw();
    var anyRewrapped = false;
    for (var pl = 0; pl < pendingLabels.length; pl++) {
        var lr0 = pendingLabels[pl], sizes = [];
        for (vi = 0; vi < lr0.frames.length; vi++) {
            var gbV = lr0.frames[vi].geometricBounds;
            sizes.push({ w: Math.abs(gbV[2] - gbV[0]) / scale, h: Math.abs(gbV[1] - gbV[3]) / scale,
                         lines: lr0.versions[vi].length, text: lr0.versions[vi] });
            if (vi > 0) lr0.frames[vi].remove();
        }
        var chosen = 0, alts = null;
        if (lr0.kind === 1) {
            if (!sizeFits(sizes[0], lr0)) {
                if (sizes.length > 1) {
                    chosen = 1; alts = [sizes[0], sizes[1]]; wrapped++;
                    if (!sizeFits(sizes[1], lr0)) overflow++;
                } else overflow++;
            }
        } else if (lr0.range && sizes.length > 1 && !sizeFits(sizes[0], lr0)) {
            // keep the first version that fits; if none does, the most compact block
            var fitted = false, bestDiag = sizeDiag(sizes[0]);
            for (vi = 1; vi < sizes.length; vi++) {
                if (sizeFits(sizes[vi], lr0)) { chosen = vi; fitted = true; break; }
                if (sizeDiag(sizes[vi]) < bestDiag) { bestDiag = sizeDiag(sizes[vi]); chosen = vi; }
            }
            if (!fitted) rangeOverflow++;
            if (chosen > 0) rangeWrapped++;
            // MyCD tries every wrapping
            if (chosen > 0 || opts.hideLabels) alts = opts.hideLabels ? sizes : sizes.slice(0, chosen + 1);
        }
        // Outside its range, a label goes on two lines if it can.
        if (lr0.away) { alts = sizes; lr0.awayAlt = sizes.length > 1 ? 1 : 0; }
        if (chosen > 0) {
            setFrameText(lr0.tf, lr0.versions[chosen].join('\r'), opts.fontSize * lr0.size, lr0.color, lr0.font);
            anyRewrapped = true;
        }
        lr0.exp.lines = lr0.versions[chosen].slice(0);
        lr0.alts = alts; lr0.alt = alts ? chosen : 0;
        exportLabels.push(lr0.exp);
        labelRecs.push(lr0);
    }
    // Lay out the wrapped labels, then center every label on its pole.
    if (anyRewrapped) redraw();
    for (pl = 0; pl < labelRecs.length; pl++) {
        var gbC = labelRecs[pl].tf.geometricBounds, ptC = labelRecs[pl].pt;
        labelRecs[pl].tf.translate(ptC[0] - (gbC[0] + gbC[2]) / 2, ptC[1] - (gbC[1] + gbC[3]) / 2);
    }
    markTime('text layout + measuring');
    if (callout) overflow = 0;   // a callout label sits beside its dot by design

    // ---- Overlaps: shift labels off their pole where they would overlap another
    // label (the selected one too, when it would cover its neighbors); labels with
    // no clear spot on their path move to the nearest clear area with a leader
    // line in the label's own text color. ----
    var shiftedIn = 0, shiftedOut = 0, unresolved = 0, crossing = 0, selMoved = '', exportLeaders = [], shrunk = 0, unwrapped = 0;
    var hiddenNames = [], defScale = 1, fullPx = 0, sizesUsed = [], smallest = 1;
    var anyAway = false;
    for (var aw = 0; aw < labelRecs.length; aw++) if (labelRecs[aw].away) anyAway = true;
    if ((shift_overlapping_labels && labelRecs.length > 1) || marker || anyAway || opts.hideLabels) {
        // MyCD: how small a label may be, from the contrast of its text with the fill it sits on.
        // The PNG's scale turns points into pixels. The selected label stays at full size.
        if (opts.hideLabels) {
            var fr = exportFrame(sb, [], export_margin, opts.canvas);
            fullPx = opts.fontSize / scale * opts.canvas.width / (fr.maxX - fr.minX);
            defScale = smallestScale(contrastRatio(default_label_fill, default_path_fill), fullPx);
        }
        var items = [];
        for (var lr = 0; lr < labelRecs.length; lr++) {
            var rec = labelRecs[lr], gbL = rec.tf.geometricBounds;
            items.push({ x: rec.pole.x, y: rec.pole.y, w: Math.abs(gbL[2] - gbL[0]) / scale, h: Math.abs(gbL[1] - gbL[3]) / scale,
                rings: rec.rings, area: ringsArea(rec.rings), fixed: rec.fixed, range: !!rec.range, callout: !!rec.callout,
                away: !!rec.away, awayAlt: rec.awayAlt || 0,
                alts: rec.alts, alt: rec.alt || 0, minScale: rec.fixed ? 1 : defScale });
        }
        var area = labelArea(sb, export_margin, opts.canvas);
        var diag = Math.sqrt(Math.pow(area.maxX - area.minX, 2) + Math.pow(area.maxY - area.minY, 2));
        var spots = (opts.hideLabels ? placeWithoutLeaders : resolveLabels)(items, { minOnDistrict: mycd_min_on_district, minOnRange: mycd_min_on_range,
            gap: label_gap * opts.fontSize / scale, maxR: diag, vertical: horizontal_preference,
            // the callout dot: no label may cover it
            obstacles: marker ? [{ x: marker.x, y: marker.y, hw: marker.r, hh: marker.r }] : null,
            shrink: label_shrink_max,
            // labels stay out of the margin
            bounds: area,
            // shortest leader, from the label's frame to its end: the text gap plus a visible line
            minLeader: (leader_text_gap + leader_min_length) * opts.fontSize / scale,
            // callouts prefer blank areas off the filled districts
            preferBlank: callout_prefer_blank, blankReach: 3,
            leaderRoom: Math.max(0, leader_clearance) * opts.fontSize / scale,
            besideDot: callout_beside_dot, arrowDepth: 0.5 * opts.fontSize / scale, minArrow: 2.2 * opts.fontSize / scale });
        // MyCD: take the hidden labels out of the document and the export.
        for (var hi = spots.length - 1; hi >= 0; hi--) {
            if (spots[hi].where !== 'hidden') continue;
            hiddenNames.unshift(labelRecs[hi].exp.lines.join(' '));
            labelRecs[hi].tf.remove();
            labelRecs.splice(hi, 1); exportLabels.splice(hi, 1); items.splice(hi, 1); spots.splice(hi, 1);
        }
        // Leader width = its path's border width (selected or default) unless set.
        markTime('placement');
        var leaderWidthSel = strokeWidthFrom(leader_line_width, style.sel.width);
        var leaderWidthDef = strokeWidthFrom(leader_line_width, style.def.width);
        // Every label's final box (its chosen version and size), for leader checks.
        var finalBoxes = labelBoxes(items, spots);
        // Apply every label's chosen version (fewer lines where placement chose
        // that) and size (up to label_shrink_max smaller) first, then lay out all
        // text once: one redraw instead of one per changed label.
        var changed = [], anyChange = false;
        for (lr = 0; lr < labelRecs.length; lr++) {
            var rcA = labelRecs[lr], spA = spots[lr];
            changed.push(false);
            if (spA.where === 'unresolved') continue;
            if (rcA.alts && spA.alt !== undefined && spA.alt !== rcA.alt) {
                var altL = rcA.alts[spA.alt];
                setFrameText(rcA.tf, altL.text.join('\r'), opts.fontSize * rcA.size, rcA.color, rcA.font);
                rcA.exp.lines = altL.text.slice(0);
                if (spA.away) { /* always on two lines outside its range */ }
                else if (spA.alt < rcA.alt) unwrapped++; else rangeWrapped++;
                changed[lr] = true;
            }
            var shrinkA = spA.scale && spA.scale < 1 ? spA.scale : 1;
            if (shrinkA < 1) {
                rcA.tf.textRange.characterAttributes.size = opts.fontSize * rcA.size * shrinkA;
                rcA.shrink = shrinkA;
                if (shrinkA < smallest) smallest = shrinkA;
                shrunk++; changed[lr] = true;
            }
            if (changed[lr]) anyChange = true;
        }
        if (anyChange) redraw();
        // Then move each label to its spot (re-centering the changed ones) and
        // draw its leader.
        for (lr = 0; lr < labelRecs.length; lr++) {
            var rc = labelRecs[lr], sp = spots[lr];
            if (sp.where === 'unresolved') { unresolved++; continue; }
            if (sp.where === 'pole' && !changed[lr]) continue;
            var tgt = toAI(sp.x, sp.y), gbT = rc.tf.geometricBounds;
            rc.tf.translate(tgt[0] - (gbT[0] + gbT[2]) / 2, tgt[1] - (gbT[1] + gbT[3]) / 2);
            rc.exp.x = sp.x; rc.exp.y = sp.y;
            if (sp.where === 'pole') continue;
            if (rc.fixed) { if (!rc.callout) selMoved = sp.where; if (sp.where === 'beside') overflow = 0; }
            else if (sp.away) rangesOut++;
            else if (sp.where === 'outside') shiftedOut++; else shiftedIn++;
            if (sp.crossing) crossing++;
            if (sp.leader) {
                // Start the leader at the edge of the text itself (the nearest
                // line of glyphs), not at the label's frame.
                var tRects = textLineRects(rc.tf);
                // The nearest point on the text whose line to the leader's end
                // crosses no other label; if none, the start found during
                // placement (the frame's edge).
                // A selected label moved to a gap keeps the start chosen for it.
                var tStart = !tRects ? null : (sp.aimed ? nearestOnRects(sp.leader[0], sp.leader[1], tRects)
                    : textLeaderStart(sp.leader[2], sp.leader[3], tRects, finalBoxes, lr));
                if (tStart && sp.aimed && crossesBoxes([tStart[0], tStart[1], sp.leader[2], sp.leader[3]], finalBoxes, lr)) tStart = null;
                if (tStart) { sp.leader[0] = tStart[0]; sp.leader[1] = tStart[1]; }
                sp.leader = gapLeader(sp.leader, leader_text_gap * opts.fontSize / scale);
                var head = sp.away && range_label_arrow ? arrowHead(sp.leader, 0.45 * opts.fontSize / scale) : null;
                if (head) sp.leader = head.line;
                // Leader color = the label's text color (label 1 or label 2),
                // unless leader_line_color names a color.
                var lColor = leader_line_color === 'auto'
                    ? (rc.fixed ? selected_label_fill : default_label_fill) : leader_line_color;
                var ln = leaderLayer.pathItems.add();
                ln.setEntirePath([toAI(sp.leader[0], sp.leader[1]), toAI(sp.leader[2], sp.leader[3])]);
                ln.filled = false; ln.stroked = true;
                ln.strokeColor = rgb(lColor); ln.strokeWidth = rc.fixed ? leaderWidthSel : leaderWidthDef;
                ln.strokeCap = StrokeCap.ROUNDENDCAP;
                ln.name = 'leader ' + rc.key;
                exportLeaders.push({ classes: 'leader ' + (rc.fixed ? 'leader-1 ' : 'leader-2 ') + rc.key,
                    x1: sp.leader[0], y1: sp.leader[1], x2: sp.leader[2], y2: sp.leader[3], arrow: head ? head.points : null });
                if (head) {
                    var tip = leaderLayer.pathItems.add(), corners = [];
                    for (var tc = 0; tc < 3; tc++) corners.push(toAI(head.points[tc][0], head.points[tc][1]));
                    tip.setEntirePath(corners);
                    tip.closed = true;
                    tip.stroked = false; tip.filled = true; tip.fillColor = rgb(lColor);
                    tip.name = 'arrow ' + rc.key;
                }
            }
        }
    }
    // Each size other than its kind's usual one gets a class in the exported SVG.
    for (var sz = 0; sz < labelRecs.length; sz++) {
        var rcS = labelRecs[sz], share = rcS.size * (rcS.shrink || 1);
        if (share === (rcS.fixed && census ? selected_label_scale : 1)) continue;
        rcS.exp.sizeClass = 'size-' + Math.round(share * 1000);
        rcS.exp.classes += ' ' + rcS.exp.sizeClass;
        for (var su = 0; su < sizesUsed.length && sizesUsed[su] !== share; su++) {}
        if (su === sizesUsed.length) sizesUsed.push(share);
    }
    if (leaderLayer.pageItems.length === 0) leaderLayer.remove();
    markTime('moving + leaders');

    // Everything drawn besides the map, so the files' blank margin goes around it too.
    var drawnBoxes = [];
    for (var db = 0; db < labelRecs.length; db++) drawnBoxes.push(boxFromAI(labelRecs[db].tf.geometricBounds));
    for (db = 0; db < exportDots.length; db++) {
        drawnBoxes.push({ x: exportDots[db].x, y: exportDots[db].y, hw: exportDots[db].r / scale, hh: exportDots[db].r / scale });
    }

    // W3C contrast: check every label shown, where it ended up, against the fills behind it.
    // Off the map the page is taken to be white.
    var toCheck = [], behind = [];
    for (var cl = 0; cl < labelRecs.length; cl++) {
        toCheck.push({ name: labelRecs[cl].exp.lines.join(' '), color: labelRecs[cl].fixed ? selected_label_fill : default_label_fill,
            box: boxFromAI(labelRecs[cl].tf.geometricBounds) });
    }
    for (cl = 0; cl < exportPaths.length; cl++)
        behind.push({ rings: exportPaths[cl].rings, fill: / selected /.test(exportPaths[cl].classes + ' ') ? selected_path_fill : default_path_fill });
    var contrast = checkContrast(toCheck, behind, 'white');
    markTime('contrast check');

    // Save the classed SVG in the output folder, or next to the source: <GEOID>.svg
    var exportNote = '';
    if (opts.exportSvg) {
        try {
            var srcFile = new File(opts.svgPath);
            var base = srcFile.name.replace(/\.svg$/i, '');
            // Named like the PNG: <GEOID>.svg, or <STATEFP>.svg for the whole state.
            var svgName = String(opts.geoid !== null ? opts.geoid : (opts.statefp || base + '_labeled')).replace(/[\\\/:*?"<>|]/g, '_');
            var outDir = opts.outputFolder || srcFile.parent.fsName;
            var outFile = new File(outDir + '/' + svgName + '.svg');
            // Never write over the source SVG itself.
            if (outFile.fsName.toLowerCase() === srcFile.fsName.toLowerCase()) outFile = new File(outDir + '/' + svgName + '_labeled.svg');
            var svgOut = buildClassedSvg({
                box: sb, frame: exportFrame(sb, drawnBoxes, export_margin, opts.canvas), scale: scale, title: base + (opts.geoid === null ? '' : ' - selected ' + opts.geoid),
                css: {
                    defFill: hexColor(default_path_fill), defStroke: hexColor(default_path_stroke_color), defWidth: style.def.width,
                    selFill: hexColor(selected_path_fill), selStroke: hexColor(selectedStroke), selWidth: style.sel.width, selInside: outlineInside,
                    defLabel: hexColor(default_label_fill), selLabel: hexColor(selected_label_fill),
                    fontSize: opts.fontSize, bold: label_1_bold, italic: census && label_1_italic && label_1_bold, selScale: census ? selected_label_scale : 1,
                    fontFamily: css_font_family, shrink: label_shrink_max, sizes: sizesUsed,
                    leaderColor: leader_line_color === 'auto' ? null : hexColor(leader_line_color),
                    leaderWidth: leader_line_width === 'auto' ? null : strokeWidthFrom(leader_line_width, style.def.width)
                },
                paths: exportPaths, labels: exportLabels, dots: exportDots, leaders: exportLeaders, markers: exportMarkers
            });
            outFile.encoding = 'UTF-8';
            outFile.lineFeed = 'Unix';
            if (!outFile.open('w')) throw new Error('cannot write ' + outFile.fsName);
            outFile.write(svgOut);
            outFile.close();
            exportNote = '\nSaved the classed SVG: ' + outFile.fsName;
            markTime('SVG export');
        } catch (eExp) {
            exportNote = '\nCould not save the classed SVG: ' + eExp.message;
        }
    }

    // Save a PNG of the finished map, asking where (suggested name: <geoid>.png)
    if (opts.exportPng) {
        try {
            // Finish every pending change on screen first, so the map behind the
            // Save dialog, and the PNG, show the final label sizes.
            doc.selection = null;
            redraw();
            // Ask where to save it, suggesting <selected GEOID>.png in the source folder
            // (<STATEFP>.png, e.g. 06.png, when the whole state is selected).
            var pngSrc = new File(opts.svgPath);
            var pngName = opts.geoid !== null ? opts.geoid
                : (opts.statefp || pngSrc.name.replace(/\.svg$/i, '') + '_labeled');
            var suggested = new File((opts.outputFolder || pngSrc.parent.fsName) + '/' + pngName.replace(/[\\\/:*?"<>|]/g, '_') + '.png');
            var pngFile = suggested;
            if (!auto) {   // automated: save to the output folder without asking
                var saveStart = new Date().getTime();
                pngFile = suggested.saveDlg('Save the map as PNG',
                    $.os.indexOf('Windows') >= 0 ? 'PNG image:*.png' : function (f) { return f instanceof Folder || /\.png$/i.test(f.name); });
                skipTime(saveStart);
            }
            if (!pngFile) throw { message: 'canceled', canceled: true };
            if (!/\.png$/i.test(pngFile.name)) pngFile = new File(pngFile.fsName + '.png');
            doc.selection = null;
            // Export to a plain-named temporary file, check it is a complete PNG, and
            // only then copy it to the chosen name. The blank margin is made by exporting
            // the artboard, resized for the moment to the drawing plus its margin. If that
            // doesn't give a valid PNG, try again cropped to the visible art, then cropped to
            // the artboard as it was, at 100% or less.
            // The document's bounds take in any other art, such as a legend.
            var bare = marginFrame(sb, drawnBoxes.concat([boxFromAI(doc.visibleBounds)]), 0);
            var attempts = [{ scale: scaleToFit(areaRect(bare)), clip: false }, { scale: Math.min(100, scaleToFit(activeBoard().artboardRect)), clip: true }];
            if (export_margin > 0 || opts.canvas) {
                var framed = areaRect(opts.canvas ? exportFrame(sb, [asBox(bare)], export_margin, opts.canvas) : marginFrame(bare, [], export_margin));
                attempts.unshift({ scale: scaleToFit(framed), clip: true, rect: framed });
            }
            var png = null, used = null, lastProblem = '';
            for (var at = 0; at < attempts.length && !png; at++) {
                var tmp = new File(Folder.temp.fsName + '/polylabel_export_' + new Date().getTime() + '.png');
                var po24 = new ExportOptionsPNG24();
                po24.antiAliasing = true;
                po24.transparency = png_transparent;
                po24.artBoardClipping = attempts[at].clip;   // false: crop to the visible art
                po24.horizontalScale = attempts[at].scale;
                po24.verticalScale = attempts[at].scale;
                try { exportPng(tmp, po24, attempts[at].rect); } catch (eX) { lastProblem = eX.message; continue; }
                var info = pngInfo(tmp);
                // Illustrator may round a size up or down by a pixel. Too large: export again very
                // slightly smaller. An expanded canvas that comes out too small: very slightly larger.
                var over = info.ok ? Math.max(info.width / opts.pngMaxWidth, info.height / opts.pngMaxHeight) : 0;
                var under = info.ok && opts.canvas && attempts[at].rect && !attempts[at].trims &&
                    (info.width < opts.pngMaxWidth || info.height < opts.pngMaxHeight);
                if ((over > 1 || under) && (attempts[at].trims || 0) < 2) {
                    attempts[at].trims = (attempts[at].trims || 0) + 1;
                    attempts[at].scale *= over <= 1 ? 1.001 : (attempts[at].trims === 1 ? 0.999 : 0.9995 / over);
                    try { tmp.remove(); } catch (eT) {}
                    at--;
                    continue;
                }
                if (info.ok) { png = tmp; used = attempts[at]; used.info = info; }
                else { lastProblem = info.problem; try { tmp.remove(); } catch (eR) {} }
            }
            if (!png) throw new Error('Illustrator did not write a valid PNG (' + lastProblem + ').');
            if (pngFile.exists) pngFile.remove();
            if (!png.copy(pngFile.fsName)) throw new Error('could not copy the PNG to ' + pngFile.fsName + ': ' + png.error);
            png.remove();
            var check = pngInfo(pngFile);
            if (!check.ok) throw new Error('the saved file is not a valid PNG (' + check.problem + ').');
            markTime('PNG export');
            exportNote += '\nSaved the PNG (' + check.width + ' x ' + check.height + ' px, ' + Math.round(used.scale * 10) / 10 + '%' +
                (used.rect ? '' : (export_margin > 0 ? ', without the blank margin: Illustrator could not export it (' + lastProblem + ')'
                    : (used.clip ? ', cropped to the artboard: the first export was not a valid PNG' : ''))) + '): ' + pngFile.fsName;
        } catch (ePng) {
            exportNote += ePng.canceled ? '\nPNG not saved (canceled).' : '\nCould not save the PNG: ' + ePng.message;
        }
    }

    var summary = ('Labeled ' + placed + ' of ' + shapes.length + ' shapes.' + restoreNote + exportNote +
        (selectedFound || opts.geoid === null ? '' : '\nNo path has ' + opts.geoidAttr + ' = "' + opts.geoid + '", so nothing got label 1.') +
        copyNote +
        '\nLabel points: ' + pointMethodText(opts.pointMethod) + (opts.pointMethod === 'weighted' ? ', ' + opts.pointWeight + '%' : '') + '.' +
        (poleReplaced && opts.pointMethod === 'weighted' ? ' ' + poleReplaced + ' shape(s) had no clear line from the medial axis point to the pole of inaccessibility, so the medial axis point was used there.' :
            (poleReplaced && opts.pointMethod === 'medial' ? ' ' + poleReplaced + ' shape(s) had too little room halfway along the medial axis, so the nearest point far enough from the edge was used there.' :
            (poleReplaced && opts.pointMethod === 'midpoint' ? ' ' + poleReplaced + ' midpoint(s) are outside their shape and were left there.' :
            (poleReplaced && opts.pointMethod === 'skeleton' ? ' ' + poleReplaced + ' shape(s) had too little room at the peak of the straight skeleton, so the pole of inaccessibility was used there.' :
            (poleReplaced && opts.pointMethod === 'triangles' ? ' ' + poleReplaced + ' shape(s) had too little room in their largest triangle, so the next largest with enough room was used there.' :
            (poleReplaced && opts.pointMethod === 'selective' ? ' ' + poleReplaced + ' shape(s) had too little room at the horizontal midpoint of the medial axis, so the pole of inaccessibility was used there.' :
            (poleReplaced ? ' ' + poleReplaced + ' midpoint(s) fell outside their shape or too close to its edge, so a point toward the pole of inaccessibility was used there.' : ''))))))) +
        (shiftedIn ? '\n' + shiftedIn + ' label(s) moved off their center to avoid overlapping, staying on their path.' : '') +
        (fontRaised ? '\nLabels are ' + Math.round(fullPx * 10) / 10 + ' px in the PNG instead of ' + Math.round(fontRaised * 10) / 10 + ' px, which is too small for their contrast.' : '') +
        (rangesOut ? '\n' + rangesOut + ' range label(s) placed outside their range, with ' + (range_label_arrow ? 'an arrow' : 'a line') + ' to it.' : '') +
        (tight ? '\n' + tight + ' label(s) in tight districts set at ' + Math.round(label_tight_scale * 100) + '% of the font size.' : '') +
        (shiftedOut ? '\n' + shiftedOut + ' label(s) had no clear spot on their path: moved to the nearest clear area with a leader line.' : '') +
        (selMoved ? '\nThe selected label moved ' + (selMoved === 'outside' ? 'off its district, with a leader line, so it doesn\'t cover other labels.' :
            (selMoved === 'beside' ? 'beside its district, which is too small to hold it.' : 'within its district so it doesn\'t cover other labels.')) : '') +
        (hiddenNames.length ? '\n' + hiddenNames.length + ' label(s) hidden (MyCD) because they had no clear spot on their own district: ' + hiddenNames.join(', ') + '.' : '') +
        (unwrapped ? '\n' + unwrapped + ' wrapped label(s) put back on fewer lines, which left more space between labels.' : '') +
        (shrunk ? '\n' + shrunk + (opts.hideLabels ? ' label(s) set smaller to show more of them, the smallest at ' + Math.round(fullPx * smallest * 10) / 10 + ' px in the PNG instead of ' + Math.round(fullPx * 10) / 10 + ' px.' :
            ' label(s) set up to ' + Math.round(label_shrink_max * 100) + '% smaller to separate them or fit their path.') : '') +
        '\n' + contrastSummary(contrast) + (opts.style ? '' : ' The districts weren\'t colored by this script, so this assumes the fill colors in its settings.') +
        (crossing ? '\n' + crossing + ' leader line(s) had no route clear of other labels and cross one.' : '') +
        (unresolved ? '\n' + unresolved + ' label(s) could not find any clear spot and were left on their center.' : '') +
        (boldMissing ? '\nNo bold font found, so label 1 is in the regular font.' : '') +
        (wrapped ? '\nThe selected label wrapped onto two lines.' : '') +
        (overflow ? '\nThe selected label still extends outside its shape.' : '') +
        (rangeWrapped ? '\n' + rangeWrapped + ' range label(s) wrapped onto more lines.' : '') +
        (rangeOverflow ? '\n' + rangeOverflow + ' range label(s) still extend outside their shape.' : '') +
        (opts.style ? '\nColored ' + styledPaths + ' map paths (borders ' + style.def.width + ' pt, selected ' +
            style.sel.width + ' pt).' + (outlineCentered ? ' Illustrator could not align the selected district\'s outline to the inside, so it is centered on the edge.' : '') + (unmatchedPaths ? ' ' + unmatchedPaths + ' paths in the document matched no SVG path and were left as they were.' : '') : '') +
        (noAttr ? '\n' + noAttr + ' paths have no ' + opts.attr + ' attribute.' : '') +
        (noMatch ? '\n' + noMatch + ' values matched neither pattern.' : '') +
        (failed ? '\n' + failed + ' shapes failed.' : '') + timingNote());
    if (auto) {
        var problems = [];
        if (placed < shapes.length) problems.push((shapes.length - placed) + ' not labeled');
        if (contrast.failed) problems.push(contrast.failed + ' label(s) failing W3C contrast');
        if (unresolved) problems.push(unresolved + ' with no clear spot');
        if (crossing) problems.push(crossing + ' leader(s) crossing a label');
        if (opts.exportSvg && exportNote.indexOf('Saved the classed SVG') < 0) problems.push('SVG not saved');
        if (opts.exportPng && exportNote.indexOf('Saved the PNG') < 0) problems.push('PNG not saved');
        return { problems: problems, summary: summary, contrast: contrast,
                 line: placed + '/' + shapes.length + ' labeled' + (shiftedOut ? ', ' + shiftedOut + ' with a leader' : '') + (hiddenNames.length ? ', ' + hiddenNames.length + ' hidden' : '') +
                       (problems.length ? '; ' + problems.join(', ') : '') };
    }
    alert(summary);

    // ---------- helpers ----------

    /**
     * Checks that a file is a complete PNG and reads its size.
     *
     * Is this file a complete PNG? Checks the signature, the IHDR header and the
     * IEND trailer; returns { ok, width, height, problem }.
     *
     * @param {File} f - the file
     * @returns {Object} { ok, width, height }, or { ok: false, problem }
     */
    function pngInfo(f) {
        if (!f.exists) return { ok: false, problem: 'no file was written' };
        f.encoding = 'BINARY';
        if (!f.open('r')) return { ok: false, problem: 'cannot read the file' };
        var len = f.length, head = f.read(24);
        f.seek(Math.max(0, len - 12));
        var tail = f.read(12);
        f.close();
        if (len < 57) return { ok: false, problem: 'file is only ' + len + ' bytes' };
        var sig = [137, 80, 78, 71, 13, 10, 26, 10];
        for (var i = 0; i < 8; i++) if (head.charCodeAt(i) !== sig[i]) return { ok: false, problem: 'not a PNG signature' };
        if (head.substr(12, 4) !== 'IHDR') return { ok: false, problem: 'no PNG header' };
        if (tail.substr(4, 4) !== 'IEND') return { ok: false, problem: 'file is cut short (no PNG end marker)' };
        /**
         * Reads a four-byte whole number from binary text.
         *
         * @param {string} s - the text
         * @param {number} o - position of its first byte
         * @returns {number} the value
         */
        function u32(s, o) { return ((s.charCodeAt(o) << 24) >>> 0) + (s.charCodeAt(o + 1) << 16) + (s.charCodeAt(o + 2) << 8) + s.charCodeAt(o + 3); }
        var w = u32(head, 16), h = u32(head, 20);
        if (!w || !h) return { ok: false, problem: 'image is 0 pixels' };
        return { ok: true, width: w, height: h };
    }

    /**
     * Makes Illustrator lay out pending text and redraw, and counts it for the timing summary.
     *
     * Illustrator lays out text lazily: until a redraw, a frame's bounds (and the
     * screen, and an export) can still show it at its default size. Redraws are
     * the slow part of a run, so they are counted for the timing summary.
     */
    function redraw() { app.redraw(); redrawCount++; }

    /**
     * Creates a centered text label on a layer.
     *
     * @param {Layer} layer - where to put it
     * @param {string} text - the label, with lines separated by \r
     * @param {number} size - font size in points
     * @param {RGBColor} color - text color
     * @param {TextFont|null} font - the font, or null for the default
     * @returns {TextFrame} the new label
     */
    function newLabelFrame(layer, text, size, color, font) {
        var tf = layer.textFrames.add();
        setFrameText(tf, text, size, color, font);
        return tf;
    }
    /**
     * Sets a label's text, font, size, color and centering.
     *
     * @param {TextFrame} tf - the label
     * @param {string} text - its text, with lines separated by \r
     * @param {number} size - font size in points
     * @param {RGBColor} color - text color
     * @param {TextFont|null} font - the font, or null to leave it
     */
    function setFrameText(tf, text, size, color, font) {
        tf.contents = text;
        if (font) tf.textRange.characterAttributes.textFont = font;
        tf.textRange.characterAttributes.size = size;
        tf.textRange.characterAttributes.fillColor = color;
        tf.textRange.paragraphAttributes.justification = Justification.CENTER;
    }

    /**
     * Tests whether a label of a given size fits inside its shape at its label point.
     *
     * @param {Size} sz - { w, h } in SVG units
     * @param {LabelRecord} lrec - the label's record, with pole and rings
     * @returns {boolean} true if it fits
     */
    function sizeFits(sz, lrec) {
        return rectFits(lrec.pole.x, lrec.pole.y, sz.w / 2, sz.h / 2, lrec.rings);
    }
    /**
     * Length of a box's diagonal, used to pick the most compact wrapping.
     *
     * @param {Size} sz - { w, h }
     * @returns {number} the length
     */
    function sizeDiag(sz) { return Math.sqrt(sz.w * sz.w + sz.h * sz.h); }

    /**
     * Leaves time spent waiting in a dialog out of the step being timed.
     *
     * @param {number} t0 - when the dialog opened, in milliseconds
     */
    function skipTime(t0) {
        var waited = new Date().getTime() - t0;
        dialogSeconds += waited / 1000; timeLast += waited;
    }
    /**
     * Ends a timed step and records how long it took.
     *
     * @param {string} step - the step's name in the summary
     */
    function markTime(step) {
        var now = new Date().getTime();
        timeMarks.push({ step: step, s: (now - timeLast) / 1000 });
        timeLast = now;
    }
    /**
     * Writes the summary's timing line.
     *
     * @returns {string} the line, starting with a line break
     */
    function timingNote() {
        var parts = [], total = 0;
        for (var t = 0; t < timeMarks.length; t++) {
            total += timeMarks[t].s;
            parts.push(timeMarks[t].step + ' ' + timeMarks[t].s.toFixed(1) + ' s');
        }
        return '\nTime: ' + parts.join(', ') + '; total ' + total.toFixed(1) + ' s (' + redrawCount + ' redraws' +
            (dialogSeconds ? '; not counting ' + dialogSeconds.toFixed(0) + ' s in dialogs' : '') + ').';
    }
    // Bold font for label 1, looked up once: the Bold style of the font new text
    // gets in this document, else Myriad Pro Bold, else Arial Bold.
    var boldFontCache;
    /**
     * Finds the bold font for label 1, once per run: the bold style of the document's text
     * font, then Myriad Pro Bold, then Arial Bold. For italics it looks for the bold italic
     * styles first, and falls back to these.
     *
     * @returns {TextFont|null} the font, or null for the regular one
     */
    function label1Font() {
        if (!label_1_bold) return null;
        if (boldFontCache !== undefined) return boldFontCache;
        boldFontCache = null;
        var family = '';
        try {
            var probe = layer1.textFrames.add();
            probe.contents = 'x';
            family = probe.textRange.characterAttributes.textFont.family;
            probe.remove();
        } catch (eProbe) {}
        var fonts = app.textFonts, fallback = null, upright = null, italic = label_1_italic && !opts.hideLabels;
        for (var i = 0; i < fonts.length && !boldFontCache; i++) {
            var f = fonts[i];
            if (italic && f.family === family && /^bold (italic|oblique|it)$/i.test(f.style)) boldFontCache = f;
            else if (f.family === family && /^bold$/i.test(f.style)) { if (italic) upright = f; else boldFontCache = f; }
            else if (!fallback && f.family === family && /bold/i.test(f.style) && !/italic|oblique|semi|demi|extra|ultra|cond/i.test(f.style)) fallback = f;
        }
        var names = ['MyriadPro-Bold', 'Arial-BoldMT'];
        if (italic) names = ['MyriadPro-BoldIt', 'Arial-BoldItalicMT'];
        else if (!boldFontCache) boldFontCache = fallback;
        for (var n = 0; n < names.length && !boldFontCache; n++) {
            try { boldFontCache = app.textFonts.getByName(names[n]); } catch (eName) {}
        }
        if (!boldFontCache) boldFontCache = upright || fallback;
        if (!boldFontCache) boldMissing = true;
        return boldFontCache;
    }

    /**
     * Lists every group and layer except the script's own.
     *
     * Every group and layer (sublayers included) in the document. Depending on the
     * Illustrator version and how the file was opened, an SVG <g id> can arrive as a
     * group or as a (sub)layer.
     *
     * @returns {Array.<(GroupItem|Layer)>} groups first, then layers
     */
    function allContainers() {
        var out = [], i;
        for (i = 0; i < doc.groupItems.length; i++) if (!inScriptLayer(doc.groupItems[i])) out.push(doc.groupItems[i]);
        /**
         * Adds each layer and its sublayers to the list, skipping the script's own.
         *
         * @param {Layers} layers - the layers to go through
         */
        (function addLayers(layers) {
            for (var j = 0; j < layers.length; j++) {
                if (layers[j].name.indexOf(LAYER_PREFIX) === 0) continue;
                out.push(layers[j]);
                addLayers(layers[j].layers);
            }
        })(doc.layers);
        return out;
    }

    /**
     * Simplifies a name for comparison: undoes Illustrator's escaping and ignores case.
     *
     * Illustrator escapes some characters in names as _xHH_ and adds _1_, _2_ ...
     * to duplicates; compare without those and without case.
     *
     * @param {string} n - a layer or group name
     * @returns {string} the simplified name
     */
    function normName(n) {
        return String(n).replace(/_x([0-9A-Fa-f]{2,4})_/g, function (m, h) { return String.fromCharCode(parseInt(h, 16)); })
            .replace(/_\d+_$/, '').replace(/^\s+|\s+$/g, '').toLowerCase();
    }

    /**
     * Counts the map shapes in a group or layer.
     *
     * @param {GroupItem|Layer} c - the container
     * @returns {number} the count
     */
    function shapeCount(c) {
        var n = 0;
        /**
         * Counts the shapes among some items, looking inside groups.
         *
         * @param {PageItems} items - the items
         */
        (function walk(items) {
            for (var i = 0; i < items.length; i++) {
                var it = items[i];
                if (it.name.indexOf(COPY_PREFIX) === 0 || it.name.indexOf(RANGE_CUT_PREFIX) === 0) continue;
                if (it.typename === 'GroupItem') walk(it.pageItems);
                else if (it.typename === 'CompoundPathItem') n++;
                else if (it.typename === 'PathItem' && it.closed && !it.clipping && !it.guides) n++;
            }
        })(c.pageItems);
        if (c.typename === 'Layer') for (var s = 0; s < c.layers.length; s++) n += shapeCount(c.layers[s]);
        return n;
    }

    /**
     * Finds the document's group or layer for an SVG group, by name or else by its number of
     * shapes.
     *
     * The document's group (or layer) for an SVG group: by name first, then, if
     * Illustrator dropped or changed the name, the one container holding exactly
     * as many shapes as the SVG group (excluding `not`).
     *
     * @param {string} name - the SVG group's id
     * @param {number} count - how many shapes it holds
     * @param {Object|null} not - a container to leave out
     * @returns {GroupItem|Layer|null} the container, or null if none or several match
     */
    function findGroup(name, count, not) {
        var cs = allContainers(), want = normName(name), i;
        for (i = 0; i < cs.length; i++) if (cs[i] !== not && normName(cs[i].name) === want) return cs[i];
        var hits = [];
        for (i = 0; i < cs.length; i++) if (cs[i] !== not && shapeCount(cs[i]) === count) hits.push(cs[i]);
        // A layer and the single group inside it can both match: take the innermost.
        for (i = hits.length - 1; i >= 0; i--) {
            for (var k = 0; k < hits.length; k++) if (k !== i && isInside(hits[k], hits[i])) { hits.splice(i, 1); break; }
        }
        return hits.length === 1 ? hits[0] : null;
    }

    /**
     * Tests whether an item sits somewhere inside a container.
     *
     * @param {Object} item - a group, layer or path
     * @param {Object} container - a group or layer
     * @returns {boolean} true if it does
     */
    function isInside(item, container) {
        for (var p = item.parent; p && p.typename !== 'Document'; p = p.parent) if (p === container) return true;
        return false;
    }

    /**
     * Hides or shows a group or layer.
     *
     * @param {GroupItem|Layer} c - the container
     * @param {boolean} hide - true to hide it
     */
    function setContainerHidden(c, hide) {
        if (c.typename === 'Layer') c.visible = !hide; else c.hidden = hide;
    }

    /**
     * Lists up to 12 groups and layers, for the "could not find the map group" message.
     *
     * @returns {string} one line each, with shape counts
     */
    function containerNames() {
        var cs = allContainers(), names = [];
        for (var i = 0; i < cs.length && names.length < 12; i++)
            names.push('  ' + (cs[i].typename === 'Layer' ? 'layer' : 'group') + ' "' + cs[i].name + '" (' + shapeCount(cs[i]) + ' shapes)');
        return names.join('\n');
    }

    /**
     * Collects the items in a group whose names start with some text.
     *
     * @param {GroupItem|Layer} group - where to look
     * @param {string} prefix - the text
     * @param {PageItem[]} out - receives the items
     */
    function findNamed(group, prefix, out) {
        for (var i = 0; i < group.pageItems.length; i++) {
            var it = group.pageItems[i];
            if (it.name.indexOf(prefix) === 0) out.push(it);
            else if (it.typename === 'GroupItem') findNamed(it, prefix, out);
        }
    }

    /**
     * Finds an item's position in a list.
     *
     * @param {Array} list - the list
     * @param {Object} item - the item
     * @returns {number} its index, or -1
     */
    function indexIn(list, item) {
        for (var i = 0; i < list.length; i++) if (list[i] === item) return i;
        return -1;
    }

    /**
     * Converts a document point to an SVG point.
     *
     * @param {number} x - x in points
     * @param {number} y - y in points
     * @returns {Point} the point, in SVG units
     */
    function fromAI(x, y) { return [sb.minX + (x - ab[0]) / scale, sb.minY + (ab[1] - y) / scale]; }
    /**
     * Converts bounds from Illustrator into a box in SVG units.
     *
     * @param {number[]} r - the bounds in points: [left, top, right, bottom]
     * @returns {Box} the box
     */
    function boxFromAI(r) {
        var a = fromAI(r[0], r[1]), b = fromAI(r[2], r[3]);
        return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, hw: Math.abs(b[0] - a[0]) / 2, hh: Math.abs(b[1] - a[1]) / 2 };
    }
    /**
     * Converts an area to a box given by its center and half sizes.
     *
     * @param {Object} f - the area: { minX, minY, maxX, maxY }
     * @returns {Box} the box: { x, y, hw, hh }
     */
    function asBox(f) { return { x: (f.minX + f.maxX) / 2, y: (f.minY + f.maxY) / 2, hw: (f.maxX - f.minX) / 2, hh: (f.maxY - f.minY) / 2 }; }
    /**
     * Converts an area from SVG units to Illustrator's form.
     *
     * @param {Object} f - the area: { minX, minY, maxX, maxY }
     * @returns {number[]} the area in points: [left, top, right, bottom]
     */
    function areaRect(f) { return toAI(f.minX, f.minY).concat(toAI(f.maxX, f.maxY)); }
    /**
     * Works out the PNG scale that fits an area inside the chosen maximum width and height.
     *
     * @param {number[]} r - the area in points: [left, top, right, bottom]
     * @returns {number} the scale in percent
     */
    function scaleToFit(r) { return pngFitScale(r[2] - r[0], r[1] - r[3], opts.pngMaxWidth, opts.pngMaxHeight); }
    /**
     * Finds the artboard that Illustrator exports.
     *
     * @returns {Artboard} the active artboard
     */
    function activeBoard() { return doc.artboards[doc.artboards.getActiveArtboardIndex()]; }
    /**
     * Exports the document as a PNG. Given an area, resizes the active artboard to it for the
     * export only, and always puts the artboard back.
     *
     * @param {File} file - the file to write
     * @param {ExportOptionsPNG24} options - the PNG's settings
     * @param {number[]} [rect] - the area in points: [left, top, right, bottom]
     * @throws {Error} if Illustrator can't resize the artboard or export the file
     */
    function exportPng(file, options, rect) {
        if (!rect) { doc.exportFile(file, ExportType.PNG24, options); return; }
        var board = activeBoard(), was = board.artboardRect;
        try {
            board.artboardRect = rect;
            doc.exportFile(file, ExportType.PNG24, options);
        } finally {
            board.artboardRect = was;
        }
    }

    /**
     * Measures the letters actually drawn, one box per line of text, using a temporary
     * outlined copy.
     *
     * The boxes of the glyphs actually drawn, one per line of text, in SVG units:
     * a temporary outlined copy of the label is measured and deleted. null if
     * that fails (the leader then starts at the label's frame).
     *
     * @param {TextFrame} tf - the label
     * @returns {TextRect[]|null} one box per line, or null if measuring failed
     */
    function textLineRects(tf) {
        var g = null;
        try {
            g = tf.duplicate().createOutline();
            var boxes = [];
            /**
             * Collects the bounds of every outlined letter.
             *
             * @param {PageItem} it - a group or path
             */
            (function walk(it) {
                if (it.typename === 'GroupItem') { for (var w = 0; w < it.pageItems.length; w++) walk(it.pageItems[w]); }
                else boxes.push(it.geometricBounds);
            })(g);
            g.remove(); g = null;
            if (!boxes.length) return null;
            var nLines = String(tf.contents).split(/[\r\n]+/).length;
            // Glyphs top to bottom; split into lines at the largest vertical gaps.
            boxes.sort(function (a, b) { return (b[1] + b[3]) - (a[1] + a[3]); });
            var cuts = [];
            for (var c = 1; c < boxes.length; c++)
                cuts.push({ at: c, gap: (boxes[c - 1][1] + boxes[c - 1][3]) / 2 - (boxes[c][1] + boxes[c][3]) / 2 });
            cuts.sort(function (a, b) { return b.gap - a.gap; });
            cuts = cuts.slice(0, nLines - 1);
            cuts.sort(function (a, b) { return a.at - b.at; });
            var rects = [], start = 0;
            for (c = 0; c <= cuts.length; c++) {
                var end = c < cuts.length ? cuts[c].at : boxes.length;
                var L = Infinity, T = -Infinity, R = -Infinity, B = Infinity;
                for (var q = start; q < end; q++) {
                    L = Math.min(L, boxes[q][0]); T = Math.max(T, boxes[q][1]);
                    R = Math.max(R, boxes[q][2]); B = Math.min(B, boxes[q][3]);
                }
                var p0 = fromAI(L, T), p1 = fromAI(R, B);
                rects.push({ x0: p0[0], y0: p0[1], x1: p1[0], y1: p1[1] });
                start = end;
            }
            return rects;
        } catch (eOut) {
            try { if (g) g.remove(); } catch (eRm) {}
            return null;
        }
    }

    /**
     * Reads a document path's outline back as rings.
     *
     * @param {PathItem|CompoundPathItem} item - the path
     * @returns {Rings} the outlines in SVG units
     */
    function itemRings(item) {
        var paths = item.typename === 'CompoundPathItem' ? item.pathItems : [item], rings = [];
        for (var i = 0; i < paths.length; i++) {
            var pts = paths[i].pathPoints, ring = [];
            for (var j = 0; j < pts.length; j++) {
                var a = pts[j].anchor;
                ring.push(fromAI(a[0], a[1]));
            }
            if (ring.length >= 3) rings.push(ring);
        }
        return rings;
    }

    /**
     * Cuts one path out of another with Pathfinder (Minus Front), keeping a hidden backup.
     * Used only when range_selected_as_dot is false.
     *
     * Pathfinder Minus Front: back loses the area of front. front is left as it is.
     * An untouched duplicate of back is kept hidden just behind it (so a later run
     * can restore it). Returns the new path / compound path, or null on failure
     * (then back is put back as it was).
     *
     * @param {PathItem|CompoundPathItem} back - the path to cut
     * @param {PathItem|CompoundPathItem} front - the path to cut out
     * @returns {PathItem|CompoundPathItem|null} the result, or null if it failed
     */
    function subtractFront(back, front) {
        var origName = back.name;
        var backup = back.duplicate(back, ElementPlacement.PLACEAFTER);
        backup.hidden = true;
        backup.name = RANGE_BACKUP_PREFIX + origName;
        var cutter = front.duplicate(front, ElementPlacement.PLACEAFTER);
        var work = back.parent.groupItems.add();
        work.move(back, ElementPlacement.PLACEBEFORE);
        back.move(work, ElementPlacement.PLACEATEND);
        cutter.move(work, ElementPlacement.PLACEATBEGINNING);
        var result = null;
        try {
            doc.selection = null;
            work.selected = true;
            app.executeMenuCommand('Live Pathfinder Subtract');
            app.executeMenuCommand('expandStyle');
            var out = doc.selection;
            if (!out || out.length !== 1) throw new Error('Pathfinder gave no single result');
            result = out[0];
            doc.selection = null;
            // Expanding leaves the result wrapped in group(s): unwrap.
            while (result.typename === 'GroupItem' && result.pageItems.length === 1) {
                var child = result.pageItems[0];
                child.move(result, ElementPlacement.PLACEBEFORE);
                result.remove();
                result = child;
            }
            if (result.typename !== 'PathItem' && result.typename !== 'CompoundPathItem') {
                throw new Error('Pathfinder gave a ' + result.typename);
            }
            result.name = RANGE_CUT_PREFIX + origName;
            return result;
        } catch (e) {
            // Put things back: drop the working items, the backup becomes the range path.
            doc.selection = null;
            try { work.remove(); } catch (e1) {}
            try { if (result) result.remove(); } catch (e2) {}
            backup.hidden = false;
            backup.name = origName;
            return null;
        }
    }

    /**
     * Makes an Illustrator color from a color setting.
     *
     * @param {string} setting - a color (see parseColor)
     * @returns {RGBColor} the color
     * @throws {Error} if the setting isn't a color
     */
    function rgb(setting) {
        var v = parseColor(setting), c = new RGBColor();
        c.red = v[0]; c.green = v[1]; c.blue = v[2];
        return c;
    }

    /**
     * Gets an SVG shape's bounds in the document.
     *
     * @param {Shape} shape - an SVG shape
     * @returns {Bounds} the bounds
     */
    function docBoundsOf(shape) {
        var b = svgBounds([shape]);
        var tl = toAI(b.minX, b.minY), br = toAI(b.maxX, b.maxY);
        return [tl[0], tl[1], br[0], br[1]];
    }

    /**
     * Collects closed paths and compound paths, looking inside groups and layers.
     *
     * @param {Array.<(PageItem|Layer)>} items - items or layers
     * @param {Array.<(PathItem|CompoundPathItem)>} out - receives the paths
     */
    function collectShapes(items, out) {
        for (var i = 0; i < items.length; i++) {
            var it = items[i];
            if (it.typename === 'Layer') { collectShapes(it.pageItems, out); collectShapes(it.layers, out); }
            else if (it.typename === 'GroupItem') collectShapes(it.pageItems, out);
            else if (it.hidden) continue; // e.g. the hidden backup of a cut range path
            else if (it.typename === 'CompoundPathItem') out.push(it);
            else if (it.typename === 'PathItem' && it.closed && !it.clipping && !it.guides) out.push(it);
        }
    }

    /**
     * Sets a path's fill, border color and border width, and rounds the border's corners.
     *
     * @param {PathItem|CompoundPathItem} item - the path
     * @param {PathStyle} st - { fill, stroke, width }
     */
    function applyPathStyle(item, st) {
        var parts = item.typename === 'CompoundPathItem' ? item.pathItems : [item];
        for (var i = 0; i < parts.length; i++) {
            var p = parts[i];
            p.filled = true;
            p.fillColor = st.fill;
            p.stroked = true;
            p.strokeColor = st.stroke;
            p.strokeWidth = st.width;
            p.strokeJoin = StrokeJoin.ROUNDENDJOIN;   // pointed corners would show as spikes
        }
    }

    /**
     * Draws a path's border inside its edge.
     *
     * Illustrator scripts can't set a stroke's alignment. Instead, a copy of the path with a
     * border twice as wide goes in a group clipped to the path's own shape, right in front of
     * the path, so only the inner half shows. The path itself keeps its fill.
     *
     * @param {PathItem|CompoundPathItem} item - the path, already styled
     * @param {PathStyle} st - { fill, stroke, width }
     * @returns {boolean} true if it worked; if not, the path keeps its centered border
     */
    function insideOutline(item, st) {
        var g = null, i;
        /**
         * Gets the separate outlines of a path.
         *
         * @param {PathItem|CompoundPathItem} it - the path
         * @returns {PathItem[]} its outlines
         */
        function partsOf(it) { return it.typename === 'CompoundPathItem' ? it.pathItems : [it]; }
        try {
            g = item.parent.groupItems.add();
            g.name = OUTLINE_PREFIX + item.name;
            g.move(item, ElementPlacement.PLACEBEFORE);
            var line = item.duplicate(g, ElementPlacement.PLACEATEND);
            var mask = item.duplicate(g, ElementPlacement.PLACEATBEGINNING);
            applyPathStyle(line, { fill: st.fill, stroke: st.stroke, width: 2 * st.width });
            var lines = partsOf(line), masks = partsOf(mask), own = partsOf(item);
            for (i = 0; i < lines.length; i++) lines[i].filled = false;
            for (i = 0; i < masks.length; i++) { masks[i].filled = false; masks[i].stroked = false; }
            masks[0].clipping = true;
            g.clipped = true;
            for (i = 0; i < own.length; i++) own[i].stroked = false;
            return true;
        } catch (e) {
            try { if (g) g.remove(); } catch (e1) {}
            return false;
        }
    }
    /**
     * Collects the visible items on visible layers, except the script's own layers.
     *
     * @param {Layers} layers - the layers
     * @param {PageItem[]} out - receives the items
     */
    function collectLayerItems(layers, out) {
        for (var i = 0; i < layers.length; i++) {
            var l = layers[i];
            if (!l.visible || l.name.indexOf(LAYER_PREFIX) === 0) continue;
            for (var j = 0; j < l.pageItems.length; j++) {
                var it = l.pageItems[j];
                if (!it.hidden && !it.guides) out.push(it);
            }
            collectLayerItems(l.layers, out);
        }
    }

    /**
     * Gets the bounds around several document items.
     *
     * @param {PageItem[]} items - the items
     * @returns {Bounds} the bounds
     */
    function artBounds(items) {
        var L = Infinity, T = -Infinity, R = -Infinity, B = Infinity;
        for (var i = 0; i < items.length; i++) {
            var g = items[i].geometricBounds;
            if (g[0] < L) L = g[0];
            if (g[1] > T) T = g[1];
            if (g[2] > R) R = g[2];
            if (g[3] < B) B = g[3];
        }
        return [L, T, R, B];
    }

    /**
     * Gets the bounds around several SVG shapes.
     *
     * @param {Shape[]} list - the shapes
     * @returns {Object} { minX, minY, maxX, maxY } in SVG units
     */
    function svgBounds(list) {
        var b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
        for (var i = 0; i < list.length; i++) {
            for (var r = 0; r < list[i].rings.length; r++) {
                var ring = list[i].rings[r];
                for (var j = 0; j < ring.length; j++) {
                    var p = ring[j];
                    if (p[0] < b.minX) b.minX = p[0];
                    if (p[0] > b.maxX) b.maxX = p[0];
                    if (p[1] < b.minY) b.minY = p[1];
                    if (p[1] > b.maxY) b.maxY = p[1];
                }
            }
        }
        return b;
    }

    // ----- original-art snapshot -----
    /**
     * Restores the original art from the hidden snapshot or, on the first run, takes the
     * snapshot.
     *
     * The first run copies every item of every layer (except this script's own
     * layers) into a hidden, locked layer, tagging each copy with its layer and
     * name. Later runs delete this script's layers and the current art, and put
     * copies of the snapshot back in the same layers, order and names. Returns
     * true if it restored, false if it took the first snapshot.
     *
     * @returns {boolean} true if it restored, false if it took the snapshot
     */
    function restoreOrSnapshot() {
        var snap = null, i;
        for (i = 0; i < doc.layers.length; i++) if (doc.layers[i].name === SNAPSHOT_LAYER) { snap = doc.layers[i]; break; }
        // 1. Remove this script's layers (labels, dots), but not the snapshot.
        removeScriptLayers(snap);
        if (!snap) { takeSnapshot(); return false; }

        // 2. Remove the current art from every other layer.
        eachArtLayer(function (layer) {
            for (var k = layer.pageItems.length - 1; k >= 0; k--) {
                try { layer.pageItems[k].locked = false; } catch (eLk) {}
                layer.pageItems[k].remove();
            }
        });
        // 3. Copy the snapshot back, top to bottom, into the layers it came from.
        withLayerOpen(snap, function () {
            var byPath = {};
            eachArtLayer(function (layer, path) { byPath[path] = layer; });
            for (var j = 0; j < snap.pageItems.length; j++) {
                var item = snap.pageItems[j], tag = String(item.name).split('|');
                if (tag.length < 3) continue;
                var target = byPath[tag[1]];
                if (!target) { target = doc.layers.add(); target.name = decodeURIComponent(tag[1].split('/').pop()); byPath[tag[1]] = target; }
                withLayerOpen(target, function () {
                    var copy = item.duplicate(target, ElementPlacement.PLACEATEND);
                    copy.name = decodeURIComponent(tag.slice(2).join('|'));
                });
            }
        });
        doc.selection = null;
        restoreNote = '\nRestored the original art before labeling (kept in the hidden layer "' + SNAPSHOT_LAYER + '").';
        return true;
    }

    /**
     * Copies all the art to a hidden, locked layer, so later runs can restore it.
     */
    function takeSnapshot() {
        var items = [];
        eachArtLayer(function (layer, path) {
            for (var k = 0; k < layer.pageItems.length; k++) items.push({ item: layer.pageItems[k], layer: layer, path: path });
        });
        var snap = doc.layers.add();
        snap.name = SNAPSHOT_LAYER;
        snap.zOrder(ZOrderMethod.SENDTOBACK);
        for (var n = 0; n < items.length; n++) {
            (function (it, idx) {
                withLayerOpen(it.layer, function () {
                    var copy = it.item.duplicate(snap, ElementPlacement.PLACEATEND);
                    copy.name = idx + '|' + it.path + '|' + encodeURIComponent(it.item.name);
                    // A document labeled by an older version of this script: keep
                    // its untouched range path, not the copied district or cut range.
                    if (copy.typename === 'GroupItem') {
                        var junk = [], backups = [];
                        findNamed(copy, COPY_PREFIX, junk);
                        findNamed(copy, RANGE_CUT_PREFIX, junk);
                        for (var q = 0; q < junk.length; q++) junk[q].remove();
                        findNamed(copy, RANGE_BACKUP_PREFIX, backups);
                        for (q = 0; q < backups.length; q++) {
                            backups[q].hidden = false;
                            backups[q].name = backups[q].name.substr(RANGE_BACKUP_PREFIX.length);
                        }
                    }
                });
            })(items[n], n);
        }
        snap.visible = false;
        snap.locked = true;
        restoreNote = '\nSaved a copy of the original art in the hidden layer "' + SNAPSHOT_LAYER +
            '"; the next run restores it before labeling. Delete that layer to start over from the document as it is.';
    }

    /**
     * Calls a function for every layer and sublayer except the script's own.
     *
     * @param {Function} fn - called as fn(layer, path) with the layer open for editing
     */
    function eachArtLayer(fn) {
        /**
         * Goes through layers and their sublayers.
         *
         * @param {Layers} layers - the layers
         * @param {string} prefix - path of the parent layer, or ''
         */
        (function walk(layers, prefix) {
            for (var i = 0; i < layers.length; i++) {
                var l = layers[i];
                if (!prefix && l.name.indexOf(LAYER_PREFIX) === 0) continue;
                var path = (prefix ? prefix + '/' : '') + encodeURIComponent(l.name);
                withLayerOpen(l, function () { fn(l, path); });
                walk(l.layers, path);
            }
        })(doc.layers, '');
    }

    /**
     * Unlocks and shows a layer and its parents while a function runs, then puts them back as
     * they were.
     *
     * @param {Layer} layer - the layer
     * @param {Function} fn - what to run
     */
    function withLayerOpen(layer, fn) {
        var chain = [], saved = [], p;
        for (p = layer; p && p.typename === 'Layer'; p = p.parent) chain.push(p);
        for (p = chain.length - 1; p >= 0; p--) {
            saved[p] = { locked: chain[p].locked, visible: chain[p].visible };
            chain[p].locked = false; chain[p].visible = true;
        }
        try { fn(); }
        finally {
            for (p = 0; p < chain.length; p++) { chain[p].locked = saved[p].locked; chain[p].visible = saved[p].visible; }
        }
    }

    /**
     * Deletes the layers that earlier runs added.
     *
     * @param {Layer|null} keep - a layer to leave alone (the snapshot)
     */
    function removeScriptLayers(keep) {
        for (var i = doc.layers.length - 1; i >= 0; i--) {
            var l = doc.layers[i];
            if (l !== keep && l.name.indexOf(LAYER_PREFIX) === 0) { l.locked = false; l.visible = true; l.remove(); }
        }
    }

    /**
     * Tests whether an item is on one of the script's own layers.
     *
     * @param {PageItem} item - the item
     * @returns {boolean} true if it is
     */
    function inScriptLayer(item) {
        for (var p = item.parent; p && p.typename !== 'Document'; p = p.parent)
            if (p.typename === 'Layer' && p.name.indexOf(LAYER_PREFIX) === 0) return true;
        return false;
    }

    /**
     * Adds a named layer on top of the others.
     *
     * @param {string} name - the layer's name
     * @returns {Layer} the new layer
     */
    function newLayer(name) {
        var l = doc.layers.add();
        l.name = name;
        return l;
    }

    /**
     * Shows the setup screen and checks what was entered.
     *
     * @param {string} svgPath - SVG to start with, or ''
     * @param {boolean} fromSelection - true if art was selected, which sets the map's position
     * @returns {RunOptions|null} the chosen options, or null if canceled
     */
    function showDialog(svgPath, fromSelection) {
        var w = new Window('dialog', 'Polylabel - label a Census district map');
        w.alignChildren = 'fill';

        var src = w.add('panel', undefined, 'Source SVG (the file this map was opened from)');
        src.alignChildren = 'fill';
        var fr = src.add('group');
        var pathField = fr.add('edittext', undefined, svgPath);
        pathField.characters = 40;
        pathField.helpTip = 'Illustrator drops the district names when it opens an SVG, so they are read from this file.';
        var browse = fr.add('button', undefined, 'Browse...');
        src.add('statictext', undefined, 'Attributes to read from the SVG. The starting values suit Census files.');
        var attrField = attrRow('Name Attribute:', label_attribute,
            'Holds each district\'s name, such as "Congressional District 23". The label text comes from it.');
        var geoidAttrField = attrRow('GEOID Attribute:', geoid_attribute,
            'Holds each district\'s ID, such as "0623". The list of districts comes from it.');
        var stateAttrField = attrRow('State Attribute:', statefp_attribute,
            'Holds the state\'s code, such as "06". It names the files when the whole state is chosen.');
        /**
         * Adds a labeled attribute field to the Source SVG section.
         *
         * @param {string} label - the field's label
         * @param {string} value - its starting value
         * @param {string} tip - help shown when the pointer rests on it
         * @returns {EditText} the field
         */
        function attrRow(label, value, tip) {
            var g = src.add('group');
            g.add('statictext', undefined, label).preferredSize.width = 110;
            var e = g.add('edittext', undefined, value);
            e.characters = 20;
            e.helpTip = tip;
            return e;
        }
        /**
         * Gets the Name Attribute field's value; a blank field means the default.
         *
         * @returns {string} the attribute's name
         */
        function nameAttr() { return attrField.text.replace(/^\s+|\s+$/g, '') || label_attribute; }
        /**
         * Gets the GEOID Attribute field's value; a blank field means the default.
         *
         * @returns {string} the attribute's name
         */
        function geoidAttr() { return geoidAttrField.text.replace(/^\s+|\s+$/g, '') || geoid_attribute; }
        /**
         * Gets the State Attribute field's value; a blank field means the default.
         *
         * @returns {string} the attribute's name
         */
        function stateAttr() { return stateAttrField.text.replace(/^\s+|\s+$/g, '') || statefp_attribute; }
        src.add('statictext', undefined, 'The map is ' +
            (fromSelection ? 'the art you selected.' : 'all the visible art, as nothing is selected.')).helpTip =
            'If the document holds other art, such as a legend, cancel, select only the map, then run the script again.';

        var ps = w.add('panel', undefined, 'Selected district');
        ps.alignChildren = 'left';
        // A list of the SVG's GEOIDs, read from the file in the Source SVG field
        // (and re-read when that or an attribute field changes). The first entry, the state's STATEFP,
        // means no district is selected. Starts on selected_geoid if it is listed.
        var gr = ps.add('group');
        gr.add('statictext', undefined, 'District to highlight:').preferredSize.width = 230;
        var geoidList = gr.add('dropdownlist', undefined, []);
        geoidList.preferredSize.width = 320;
        geoidList.helpTip = 'This district gets Label 1 and its own colors. Choose the first entry, the whole state, to give every district Label 2.';
        var choices = [], loadedFrom = '';
        /**
         * Combines the file and attribute fields into one value, to tell whether the district
         * list is out of date.
         *
         * @returns {string} the combined value
         */
        function sourceKey() { return [pathField.text, nameAttr(), geoidAttr(), stateAttr()].join('\n'); }
        /**
         * Fills the district list from an SVG file.
         *
         * @param {string} path - the SVG's path
         * @param {string|null} want - GEOID to select if it is listed; otherwise the state's
         *   entry is selected
         */
        function loadChoices(path, want) {
            choices = [];
            loadedFrom = sourceKey();
            var f = new File(path);
            if (f.exists) {
                f.encoding = 'UTF-8';
                if (f.open('r')) {
                    var t = f.read(); f.close();
                    choices = geoidChoices(t, nameAttr(), geoidAttr(), stateAttr());
                }
            }
            geoidList.removeAll();
            var pick = 0;
            for (var c = 0; c < choices.length; c++) {
                geoidList.add('item', choices[c].text);
                if (want !== null && want !== undefined && choices[c].value === String(want)) pick = c;
            }
            if (choices.length) geoidList.selection = pick;
        }
        /**
         * Gets the GEOID chosen in the list.
         *
         * @returns {string|null} the GEOID, or null for the whole state
         */
        function currentGeoid() {
            return geoidList.selection ? choices[geoidList.selection.index].value : null;
        }
        loadChoices(svgPath, selected_geoid);
        /**
         * Lets the user choose the source SVG, then reloads the district list.
         */
        browse.onClick = function () {
            var f = File.openDialog('Select the source SVG', 'SVG files:*.svg');
            if (f) { var keep = currentGeoid(); pathField.text = f.fsName; loadChoices(f.fsName, keep); }
        };
        /**
         * Reloads the district list after the SVG or an attribute field changes.
         */
        pathField.onChange = attrField.onChange = geoidAttrField.onChange = stateAttrField.onChange = function () {
            if (sourceKey() !== loadedFrom) loadChoices(pathField.text, currentGeoid());
        };
        var styleBox = ps.add('checkbox', undefined, 'Color the districts');
        styleBox.helpTip = 'Sets the fill and border of every district. Turn it off to keep the map\'s own colors. The colors are set at the top of the script.';
        styleBox.value = true;

        var p1 = w.add('panel', undefined, 'Label 1: selected district (from Name Attribute)');
        p1.alignChildren = 'left';
        var re1 = row(p1, 'Text to use (regular expression):', '([^\\s]+)\\s([^\\s]+)$', 20,
            'Picks the label out of the name. The starting value takes the last two words: "Congressional District 23" gives "District 23". It needs two groups in parentheses.');
        var trim1 = p1.add('checkbox', undefined, 'Remove leading zeros from the number (District 07 becomes District 7)');
        trim1.value = true;
        var wrap = p1.add('checkbox', undefined, 'Allow two lines, with the number under the word, if one line doesn\'t fit');
        wrap.value = true;

        var p2 = w.add('panel', undefined, 'Label 2: every other district (from Name Attribute)');
        p2.alignChildren = 'left';
        // Paths with no GEOID (merged ranges) skip the regex and show their whole value.
        var re2 = row(p2, 'Text to use (regular expression):', '\\d+$', 20,
            'Picks the label out of the name. The starting value takes the number at the end: "Congressional District 23" gives "23". Merged districts always show their whole range, such as "28-39".');
        var trim2 = p2.add('checkbox', undefined, 'Remove leading zeros (07 becomes 7)');
        trim2.value = true;

        var po = w.add('panel', undefined, 'Label position and size ("auto" fits the size of the map)');
        po.alignChildren = 'left';
        var pointRow = po.add('group');
        pointRow.add('statictext', undefined, 'Label point:').preferredSize.width = 230;
        var pointList = pointRow.add('dropdownlist', undefined, []);
        pointList.preferredSize.width = 270;
        pointList.helpTip = 'Where each label starts. Labels that would overlap are then moved apart. Entries marked (mix) combine other methods.';
        var pointPick = 0;
        for (var pm = 0; pm < LABEL_POINT_METHODS.length; pm++) {
            // List entries can't be given a text color, so mixed methods are marked in words.
            pointList.add('item', LABEL_POINT_METHODS[pm].text + (LABEL_POINT_METHODS[pm].mix ? ' (mix)' : ''));
            if (LABEL_POINT_METHODS[pm].id === label_point_method) pointPick = pm;
        }
        pointList.selection = pointPick;
        pointRow.add('statictext', undefined, 'Weight (%):');
        var weightField = pointRow.add('edittext', undefined, String(weighted_position));
        weightField.characters = 5;
        weightField.helpTip = 'Weighted only: how far to slide the label point. 0 = at the medial axis point, 100 = at the pole of inaccessibility.';
        var pointHint = po.add('statictext', undefined, '');
        pointHint.preferredSize.width = 640;
        // The description is blue for mixed methods. Left in the usual color if this fails.
        var plainPen = null, mixPen = null;
        try {
            plainPen = pointHint.graphics.foregroundColor;
            mixPen = pointHint.graphics.newPen(pointHint.graphics.PenType.SOLID_COLOR, [0.2, 0.55, 0.95, 1], 1);
        } catch (ePen) { mixPen = null; }
        var size = row(po, 'Label font size (pt or auto):', String(label_font_size), 6,
            'The size of both labels. A label may be made slightly smaller to fit.');
        var prec = row(po, 'Label point precision (pt or auto):', 'auto', 6,
            'How exactly the pole of inaccessibility is found. Leave it on auto unless labels look off-center; smaller numbers are slower.');
        var dotRow = po.add('group');
        var dot = dotRow.add('checkbox', undefined, 'Mark each label point with a dot');
        dot.preferredSize.width = 230;
        dot.helpTip = 'Useful for checking or comparing label points. Leave it off for a finished map.';
        dotRow.add('statictext', undefined, 'Dot diameter (pt or auto):');
        var dsz = dotRow.add('edittext', undefined, 'auto');
        dsz.characters = 6;
        dsz.helpTip = 'The size of the dots, when they are turned on.';

        var pf = w.add('panel', undefined, 'Files to save (named after the district, such as 0623, or the state, such as 06)');
        pf.alignChildren = 'left';
        var exp = pf.add('checkbox', undefined, 'Save an SVG that can be restyled with CSS');
        exp.value = export_classed_svg;
        exp.helpTip = 'Its colors, borders and text sizes are all in one <style> block, so they are easy to edit later.';
        var pngBox = pf.add('checkbox', undefined, 'Save a PNG image');
        pngBox.value = export_png;
        var pngRow = pf.add('group'), pngTip = 'The PNG is made as large as fits inside this width and height, margin included. Its proportions stay the same.';
        pngRow.add('statictext', undefined, 'PNG maximum width x height (px):').preferredSize.width = 230;
        var pngWide = pngRow.add('edittext', undefined, String(png_max_width));
        pngRow.add('statictext', undefined, 'x');
        var pngHigh = pngRow.add('edittext', undefined, String(png_max_height));
        pngWide.characters = pngHigh.characters = 6;
        pngWide.helpTip = pngHigh.helpTip = pngTip;
        var cdRow = pf.add('group');
        var cdBox = cdRow.add('checkbox', undefined, 'MyCD');
        cdBox.value = mycd;
        cdBox.helpTip = 'Sets the PNG size above, fills any unused space with empty canvas, and multiplies the label font size, typed or auto. No leader lines are drawn: labels that do not fit are made smaller if their contrast allows it, or else hidden, smallest districts first. The selected label always shows at full size. This applies to the document and the SVG too.';
        cdRow.add('statictext', undefined, 'Small PNG, exactly ' + mycd_png_max_width + ' x ' + mycd_png_max_height + ' px, with labels ' + mycd_font_scale + ' times the size');
        var plainWide = pngWide.text, plainHigh = pngHigh.text, cdWas = false;   // the sizes to go back to
        var orow = pf.add('group');
        orow.add('statictext', undefined, 'Output folder:');
        var outField = orow.add('edittext', undefined, rememberedOutput());
        outField.characters = 34;
        var outBrowse = orow.add('button', undefined, 'Browse...');
        /**
         * Lets the user choose the output folder.
         */
        outBrowse.onClick = function () {
            var start = new Folder(outField.text || Folder.myDocuments.fsName);
            var f = start.exists ? start.selectDlg('Choose the output folder') : Folder.selectDialog('Choose the output folder');
            if (f) outField.text = f.fsName;
        };
        pf.add('statictext', undefined, 'If blank, files go next to the source SVG. Without Automate, you are asked where to save the PNG.');
        outField.helpTip = 'SVG files with the same name are replaced without asking. With Automate, PNG files are too.';

        var pa = w.add('panel', undefined, 'Automate');
        pa.alignChildren = 'left';
        var autoBox = pa.add('checkbox', undefined, 'Automate: make and save a map for every entry in the district list, without prompts');
        autoBox.value = automate;
        autoBox.helpTip = 'Needs an output folder. The district chosen above is ignored: the whole state and every district each get their own files.';

        /**
         * Keeps the setup screen in step with its choices: describes the chosen label point
         * method, sets the PNG size for MyCD, and grays out fields that aren't in use.
         */
        function syncFields() {
            var chosen = LABEL_POINT_METHODS[pointList.selection ? pointList.selection.index : pointPick];
            pointHint.text = chosen.hint;
            if (mixPen && plainPen) try { pointHint.graphics.foregroundColor = chosen.mix ? mixPen : plainPen; } catch (eColor) {}
            weightField.enabled = chosen.id === 'weighted';
            dsz.enabled = !!dot.value;
            var cd = !!cdBox.value;
            if (cd !== cdWas) {
                if (cd) { plainWide = pngWide.text; plainHigh = pngHigh.text; }
                pngWide.text = cd ? String(mycd_png_max_width) : plainWide;
                pngHigh.text = cd ? String(mycd_png_max_height) : plainHigh;
                cdWas = cd;
            }
            pngWide.enabled = pngHigh.enabled = !!pngBox.value && !cd;
        }
        pointList.onChange = dot.onClick = pngBox.onClick = cdBox.onClick = syncFields;
        syncFields();

        var b = w.add('group');
        b.alignment = 'right';
        b.add('button', undefined, 'Cancel', { name: 'cancel' });
        b.add('button', undefined, 'Run', { name: 'ok' });

        while (true) {
            if (w.show() !== 1) return null;
            var r1, r2;
            try { r1 = new RegExp(re1.text); r2 = new RegExp(re2.text); }
            catch (e) { alert('The "Text to use" for Label 1 or Label 2 is not a valid regular expression:\n' + e.message); continue; }
            if (!new File(pathField.text).exists) { alert('Choose the SVG file the map came from.'); continue; }
            // A field edited just before OK may not have refreshed the list yet.
            if (sourceKey() !== loadedFrom) {
                var kept = currentGeoid();
                loadChoices(pathField.text, kept);
                if (currentGeoid() !== kept) { alert('The list of districts has changed. Check the selected district, then click Run again.'); continue; }
            }
            if (choices.length < 2 && !confirm('No path in this SVG has the attribute "' + geoidAttr() +
                '", so no district can be selected and every path is labeled as a range.\n\nContinue anyway?')) continue;
            var method = LABEL_POINT_METHODS[pointList.selection ? pointList.selection.index : pointPick].id;
            var weight = parseFloat(weightField.text);
            if (method === 'weighted' && !(weight >= 0 && weight <= 100)) { alert('The weight must be a number from 0 (at the medial axis point) to 100 (at the pole of inaccessibility).'); continue; }
            var maxW = Number(pngWide.text), maxH = Number(pngHigh.text);
            if (pngBox.value && !(maxW >= 1 && maxH >= 1)) { alert('The PNG maximum width and height must both be numbers of pixels, such as 2400.'); continue; }
            var outPath = outField.text.replace(/^\s+|\s+$/g, '');
            if (outPath && !new Folder(outPath).exists) { alert('The output folder does not exist:\n' + outPath); continue; }
            if (autoBox.value && !outPath) { alert('Automate needs an output folder: choose one with Browse...'); continue; }
            if (autoBox.value && !exp.value && !pngBox.value) { alert('Automate saves files: tick "Save an SVG", "Save a PNG image", or both.'); continue; }
            if (autoBox.value && !choices.length) { alert('The list of districts is empty, so there is nothing to automate.'); continue; }
            if (outPath) rememberOutput(new Folder(outPath).fsName);
            var list = [];
            for (var ci = 0; ci < choices.length; ci++) list.push({ value: choices[ci].value, statefp: choices[ci].statefp });
            return {
                automate: autoBox.value,
                outputFolder: outPath ? new Folder(outPath).fsName : '',
                choices: list,
                svgPath: pathField.text,
                attr: nameAttr(),
                geoidAttr: geoidAttr(),
                // the STATEFP entry = no selected district
                geoid: currentGeoid(),
                // the state's FIPS code (06): the file name when no district is selected
                statefp: choices.length ? choices[0].statefp : '',
                pointMethod: method,
                pointWeight: method === 'weighted' ? weight : 0,
                style: styleBox.value,
                re1: r1, re2: r2,
                // 'auto' or a number; resolved once the map's size is known.
                fontSize: autoOr(size.text),
                fontScale: cdBox.value ? mycd_font_scale : 1,
                hideLabels: !!cdBox.value,
                canvas: cdBox.value ? { width: mycd_png_max_width, height: mycd_png_max_height } : null,
                trimZeros1: trim1.value,
                trimZeros2: trim2.value,
                wrap: wrap.value,
                precision: autoOr(prec.text),
                dot: dot.value,
                dotSize: autoOr(dsz.text),
                exportSvg: exp.value,
                exportPng: pngBox.value,
                pngMaxWidth: Math.floor(maxW),
                pngMaxHeight: Math.floor(maxH)
            };
        }

        /**
         * Gets the small file that remembers the output folder.
         *
         * @returns {File} the file, which may not exist yet
         */
        function outputPrefsFile() { return new File(Folder.userData.fsName + '/polylabel-labels-output-folder.txt'); }
        /**
         * Gets the output folder to start with: the setting, or else the last one used.
         *
         * @returns {string} the folder's path, or ''
         */
        function rememberedOutput() {
            if (output_folder) return output_folder;
            try {
                var f = outputPrefsFile();
                if (f.exists && f.open('r')) { var t = f.read(); f.close(); return t.replace(/^\s+|\s+$/g, ''); }
            } catch (eP) {}
            return '';
        }
        /**
         * Remembers an output folder for next time.
         *
         * @param {string} path - the folder's path
         */
        function rememberOutput(path) {
            try { var f = outputPrefsFile(); f.encoding = 'UTF-8'; if (f.open('w')) { f.write(path); f.close(); } } catch (eP) {}
        }

        /**
         * Reads a number typed in a field.
         *
         * @param {string} text - the field's text
         * @returns {number|string} the number, or 'auto' if it isn't above 0
         */
        function autoOr(text) {
            var v = parseFloat(text);
            return isNaN(v) || v <= 0 ? 'auto' : v;
        }

        /**
         * Adds a labeled field to a section.
         *
         * @param {Object} parent - the section
         * @param {string} label - the field's label
         * @param {string} value - its starting value
         * @param {number} chars - its width in characters
         * @param {string} tip - help shown when the pointer rests on it
         * @returns {EditText} the field
         */
        function row(parent, label, value, chars, tip) {
            var r = parent.add('group');
            r.add('statictext', undefined, label).preferredSize.width = 230;
            var e = r.add('edittext', undefined, value);
            e.characters = chars;
            e.helpTip = tip;
            return e;
        }
    }

    /**
     * Shows a small progress window for a single run.
     *
     * @param {number} total - how many shapes there are
     * @returns {Object} { update, close }
     */
    function makeProgress(total) {
        var w = new Window('palette', 'Polylabel');
        var bar = w.add('progressbar', undefined, 0, total);
        bar.preferredSize.width = 300;
        w.show();
        return {
            /**
             * Moves the progress bar.
             *
             * @param {number} i - shapes done so far
             */
            update: function (i) { bar.value = i; w.update(); },
            /**
             * Closes the progress window.
             */
            close: function () { w.close(); }
        };
    }
}

/**
 * An unnamed function that runs as soon as the script loads. Does one interactive run and, if
 * Automate was ticked, one automated run per entry in the list, with a progress window, a log
 * file and a final message.
 *
 * Driver: one interactive run; with Automate ticked, one automated run per entry
 * of the dialog's list (the whole state first, then each GEOID). Each run restores
 * the original art first, so every map starts clean. A log of every run's summary
 * is saved in the output folder. The batch ends with the document put back as it was
 * and fitted in the window.
 *
 * @name driver
 * @function
 */
(function () {
    // Whether the document matches its file, noted before the script changes anything.
    var startFile = null;
    try { if (app.activeDocument.saved && app.activeDocument.fullName.exists) startFile = app.activeDocument.fullName; } catch (eDoc) {}
    var first = polylabelRun(null);
    if (!first || !first.automate) return;
    var o = first.automate, list = o.choices, t0 = new Date().getTime();
    var lines = [], log = [], bad = 0, done = 0, stopped = '', checked = 0, failing = 0, lowest = Infinity;
    var cache = { shapes: null };   // the parsed SVG, shared by every run of this batch
    var srcBase = new File(o.svgPath).name.replace(/\.svg$/i, '');

    var w = new Window('palette', 'Polylabel - Automate');
    w.alignChildren = 'fill';
    var info = w.add('statictext', undefined, 'Starting...');
    info.preferredSize.width = 340;
    var bar = w.add('progressbar', undefined, 0, list.length);
    w.show();

    for (var i = 0; i < list.length; i++) {
        var id = list[i].value !== null ? list[i].value : (o.statefp || list[i].statefp) + ' (whole state)';
        info.text = 'Labeling ' + (i + 1) + ' of ' + list.length + ': ' + id;
        bar.value = i;
        w.update();
        var run = {};
        for (var k in o) run[k] = o[k];
        run.geoid = list[i].value;
        run.automated = true;
        run.automate = false;
        run.cache = cache;
        var r = null;
        try { r = polylabelRun(run); }
        catch (e) {
            if (e && e.polylabelAbort) { stopped = id + ': ' + e.message; break; }
            r = { problems: ['error: ' + (e && e.message ? e.message : e) + (e && e.line ? ' (line ' + e.line + ')' : '')], line: '', summary: '' };
        }
        done++;
        if (!r) r = { problems: ['the run stopped early'], line: '', summary: '' };
        if (r.problems.length) bad++;
        lines.push(id + ': ' + (r.line || r.problems.join(', ')));
        var detail = '';
        if (r.contrast) {
            checked += r.contrast.total;
            failing += r.contrast.failed;
            if (r.contrast.total) lowest = Math.min(lowest, r.contrast.lowest);
            // Every label's ratio, grouped by text color and the color behind it.
            for (var g = 0; g < r.contrast.groups.length; g++) {
                var q = r.contrast.groups[g];
                detail += '\n  ' + (q.ratio < 4.5 ? 'FAIL ' : 'pass ') + ratioText(q.ratio) + ', ' + q.color + ' on ' + q.on + ': ' + q.names.join('; ');
            }
            detail = '\nW3C contrast by label:' + detail;
        }
        log.push('==== ' + id + ' ====\n' + (r.summary || r.problems.join('\n')) + detail + '\n');
    }
    bar.value = list.length;
    w.close();

    var secs = Math.round((new Date().getTime() - t0) / 100) / 10;
    // Total runtime of the batch (dialogs not included), e.g. "9 min 30 s (570.2 s)".
    var whole = Math.round(secs);
    var runtime = 'Total runtime: ' + (whole >= 60 ? Math.floor(whole / 60) + ' min ' + (whole % 60) + ' s (' + secs + ' s)' : secs + ' s') +
        ' for ' + done + ' of ' + list.length + ' entries' +
        (done ? ', average ' + Math.round(secs / done * 10) / 10 + ' s each' : '');
    var contrastLine = !checked ? '' : 'W3C contrast check: ' + (failing ? failing + ' of ' + checked + ' labels FAIL level AA' : 'all ' + checked + ' labels pass level AA') +
        ' (4.5:1 or more); lowest ratio ' + ratioText(lowest) + '\n';
    var logNote = '';
    try {
        var lf = new File(o.outputFolder + '/' + srcBase + '_polylabel-log.txt');
        lf.encoding = 'UTF-8';
        if (lf.open('w')) {
            lf.write(cleanLog('Polylabel Automate: ' + o.svgPath + '\n' + dateText(new Date()) + '\n' + runtime + '\n' + contrastLine + '\n' +
                lines.join('\n') + (stopped ? '\n\nStopped: ' + stopped : '') + '\n\n' + log.join('\n')));
            lf.close();
            logNote = '\nFull summaries: ' + lf.fsName;
        }
    } catch (eLog) {}

    var ending = revertDocument();
    try {
        app.redraw();
        app.executeMenuCommand('fitall');   // View > Fit All in Window
    } catch (eFit) {}

    var issues = [];
    for (var j = 0; j < lines.length; j++) if (/; |error|stopped/.test(lines[j])) issues.push(lines[j]);
    alert('Automate ' + (stopped ? 'stopped' : 'finished') + ': processed ' + done + ' of ' + list.length +
        ' entries in ' + secs + ' s, saving to\n' + o.outputFolder +
        (stopped ? '\n\nStopped at ' + stopped : '') +
        (issues.length ? '\n\n' + issues.length + ' with problems:\n' + issues.slice(0, 15).join('\n') +
            (issues.length > 15 ? '\n...and ' + (issues.length - 15) + ' more (see the log).' : '')
            : (stopped ? '' : '\n\nNo problems.')) +
        logNote +
        '\n\n' + ending);

    /**
     * Writes a date and time for the log without the time zone, which hints at a location.
     *
     * @param {Date} d - the date
     * @returns {string} such as "2026-12-23 09:05"
     */
    function dateText(d) {
        /**
         * Writes a number with at least two digits.
         *
         * @param {number} n - the number
         * @returns {string} such as "05"
         */
        function two(n) { return (n < 10 ? '0' : '') + n; }
        return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + ' ' + two(d.getHours()) + ':' + two(d.getMinutes());
    }
    /**
     * Removes personal and system details from the log: folder paths are cut down to the file
     * name, and the names of the user's account and computer are taken out wherever they appear.
     *
     * @param {string} text - the log
     * @returns {string} the cleaned log
     */
    function cleanLog(text) {
        var home = '', names = [], part = '[^\\\\/:*?"<>|\\r\\n]+', i;
        try { home = new Folder('~').fsName; } catch (e1) {}
        try { names.push($.getenv('USERNAME'), $.getenv('USER'), $.getenv('COMPUTERNAME')); } catch (e2) {}
        if (home) {
            names.push(home.replace(/[\\\/]+$/, '').replace(/^.*[\\\/]/, ''));
            // The home folder first, as an account name may contain spaces.
            text = text.replace(new RegExp(literal(home), 'gi'), 'C:\\home');
        }
        // C:\folder\file and \\server\folder\file, then ~/folder/file and /c/folder/file.
        text = text.replace(new RegExp('[A-Za-z]:[\\\\/](?:' + part + '[\\\\/])*', 'g'), '');
        text = text.replace(new RegExp('\\\\\\\\(?:' + part + '\\\\)+', 'g'), '');
        text = text.replace(/(^|[\s("'])(?:~|\/[^\s\/\\:*?"<>|]+)(?:\/[^\s\/\\:*?"<>|]+)*\//gm, '$1');
        for (i = 0; i < names.length; i++)
            if (names[i] && names[i].length > 2)
                text = text.replace(new RegExp('(^|[^A-Za-z0-9])' + literal(names[i]) + '(?![A-Za-z0-9])', 'gi'), '$1[removed]');
        return text;

        /**
         * Escapes text so a regular expression matches it exactly.
         *
         * @param {string} s - the text
         * @returns {string} the escaped text
         */
        function literal(s) { return s.replace(/[\\^$.*+?()\[\]{}|\/]/g, '\\$&'); }
    }
    /**
     * Words a contrast ratio for the log, rounded down so it never reads as better than it is.
     *
     * @param {number} ratio - the ratio
     * @returns {string} such as "8.5:1 (AAA)"
     */
    function ratioText(ratio) {
        return Math.floor(ratio * 10) / 10 + ':1 (' + (ratio >= 7 ? 'AAA' : (ratio >= 4.5 ? 'AA' : 'below AA')) + ')';
    }
    /**
     * Puts the document back as it was before the batch. If it matched its file when the script
     * started, the file is closed without saving and opened again. Otherwise it had changes
     * that aren't in the file, so they are kept: the original art is restored from the hidden
     * copy, and the script's layers are removed.
     *
     * @returns {string} what was done, for the final message
     */
    function revertDocument() {
        var closed = false;
        try {
            if (startFile && startFile.exists) {
                var level = app.userInteractionLevel;
                app.userInteractionLevel = UserInteractionLevel.DONTDISPLAYALERTS;
                try {
                    app.activeDocument.close(SaveOptions.DONOTSAVECHANGES);
                    closed = true;
                    app.open(startFile);
                } finally { app.userInteractionLevel = level; }
                return 'The document was reverted to its saved file.';
            }
            polylabelRun({ automated: true, restoreOnly: true });
            return 'The original art was restored. The document had unsaved changes before this run (such as an earlier labeling), so it was not reverted to its file.';
        } catch (eRev) {
            return closed ? 'The document was closed without saving, but could not be opened again (' + eRev.message + '). Open it from\n' + startFile.fsName
                : 'The document could not be reverted (' + eRev.message + '). Use File > Revert, or close it without saving.';
        }
    }
})();
