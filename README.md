[![Forum](https://img.shields.io/badge/dynamic/json?style=flat&label=Forum&color=41BDF5&logo=homeassistant&logoColor=white&suffix=%20posts&url=https://community.home-assistant.io/t/new-lovelace-card-flex-cells-card/919780.json&query=$.posts_count)](https://community.home-assistant.io/t/new-lovelace-card-flex-cells-card/919780)
[![GitHub Discussions](https://img.shields.io/github/discussions/michalowskil/flex-cells-card?logo=github&logoColor=white&label=Discussions)](https://github.com/michalowskil/flex-cells-card/discussions)
[![Downloads](https://img.shields.io/github/downloads/michalowskil/flex-cells-card/total?label=Downloads&logo=github)](https://github.com/michalowskil/flex-cells-card/releases)
[![Latest release downloads](https://img.shields.io/github/downloads/michalowskil/flex-cells-card/latest/total?label=Latest%20downloads&logo=github)](https://github.com/michalowskil/flex-cells-card/releases/latest)

# Flex Cells Card

A Lovelace card for Home Assistant that lets you add **icons**, **text**, **entities**, **charts**, **attributes**, or **input controls** in flexible cell layouts — fully configurable from a **visual editor** (EN/PL/IT/DE), so **no documentation is required** to get started.

If you like this card, please consider giving it a ⭐ on GitHub: [![Star on GitHub](https://img.shields.io/github/stars/michalowskil/flex-cells-card.svg?style=social)](https://github.com/michalowskil/flex-cells-card)

## Features
- Mix cells with **Icon / Text / Entity / Chart / Metadata / Input Control**
- **Dynamic Rules**: Color & Content Overrides, including date/time comparisons
- **Sorting** by one or more columns in one or more **groups**
- Using **icons and colors assigned to entities by the system**
- **Per-cell actions:** tap, hold, double-tap (mobile-friendly)
- Per-cell **alignment**, **text transform**, **color**, **size**, **letter spacing**
- Entities with unit handling and optional precision
- Visual editor, drag-and-drop rows/columns, zebra rows, responsive columns
- Optional freeze of the header row and first visible column for large tables
- **HTML templates** thanks to which the card can look exactly as you want (HTML and CSS knowledge required)
- Each cell and row allows you to configure **custom CSS**, you don't need to use "card_mod" for this

## Installation

Choose one installation method, via [HACS](https://www.hacs.xyz/docs/use/download/download/) or manually.

HACS is built into Home Assistant as the Marketplace (**Settings → Marketplace**), starting with 2026.11. [What this means for you](https://www.hacs.xyz/docs/marketplace/).

### HACS/Marketplace

1. In HACS/Marketplace use the search bar and type **Flex Cells Card**.
2. Install the card.
3. Reload browser cache if needed.

### Manual

1. Download `flex-cells-card.js` from the latest release and place it under  
   `config/www/flex-cells-card/flex-cells-card.js`.
2. Add a resource in **Edit Dashboard → ⋮ → Manage resources**:  
   `/local/flex-cells-card/flex-cells-card.js` (type: **JavaScript module**).
3. Hard refresh the browser.

> Compatibility: **Flex Cells Card ≥ v0.23.0** requires **Home Assistant Core ≥ 2026.2** (MD3 frontend). On older cores the visual editor dropdowns will not work; use an earlier FCC release if you must stay on an older HA version. For **Home Assistant Core ≥ 2026.5**, use **Flex Cells Card ≥ v0.25.0** because older FCC editor builds depended on Home Assistant's removed `ha-textfield` component and may show missing text inputs.

## Usage
Add the card in the UI and configure everything from the visual editor.

## Video

Olli from the YouTube channel [@smarterkram](https://www.youtube.com/@smarterkram) recorded a video explaining this card. If you know German, I encourage you to watch it https://www.youtube.com/watch?v=oh36grjbPDQ

## Tips & Tricks

- How sorting works
  - Sorting works "after applying" dynamic rules, meaning what's visible is sorted.
  - Sorting works even if the column being sorted is hidden (breakpoint).

- Available colors
  - You can specify colors in various formats, one of which is variables, for example "var(--state-active-color)". You can find a list of variables at [this link](https://github.com/home-assistant/frontend/blob/dev/src/resources/theme/color/color.globals.ts).

- Search & Replace
  - If you want to perform the same action on multiple rows/cells, use the code editor and the "search & replace" function - to see additional options press Ctrl + F in code editor. For example, if you want to remove all underlines, search for "underline: true" and replace it with "underline: false".

- Camera snapshots (refresh cadence)
  - Applies only to `Entity display: Camera snapshot`.
  - Precedence: per-cell `camera_snapshot_ttl_ms` → if empty, use card-level `camera_snapshot_ttl_ms` → if neither set, default is 5000 ms.
  - TTL controls how often the card asks HA for a new snapshot (adds a cache-buster); it does **not** change how/when the camera itself captures frames.

## Dynamic rules

- If you see the value "null" for an attribute in developer tools and want to use it in dynamic rules, don't enter "null" but leave value input empty. Empty means "null".
- If the condition selects an entity (and optional metadata path), the rule compares that **raw** state or attribute. If the entity field is empty, the rule compares the cell's visible value, including Date/Time format tokens. For date/time checks, point the condition at the helper/sensor state or a timestamp attribute, not at formatted display text such as `REL`.
- **Numbers** use `>`, `>=`, `<`, `<=`, `between`. **Text** uses `=`, `!=`, `contains`, `not_contains` (case-insensitive). If both sides of `=` / `!=` are numbers, the comparison is numeric; otherwise it is text.
- **Date / time** values also work with `>`, `>=`, `<`, `<=`, `=`, `!=`, and `between`. Supported raw formats:
  - time: `HH:MM` or `HH:MM:SS` (`08:00`, `22:00:00`) — `input_datetime` time-only, `time` entities
  - date: `YYYY-MM-DD` (`2026-08-24`) — `date` entities, date-only helpers
  - datetime: Home Assistant `YYYY-MM-DD HH:MM:SS` or ISO-8601 (`2026-08-24T22:00:00`, with `Z` or `+02:00`) — `datetime` / `input_datetime`, `device_class: timestamp`, `last_changed`, `last_updated`
  - unix timestamps (seconds or milliseconds) are treated as datetime
- How mixed types are compared:
  - time vs time: time of day (seconds from midnight)
  - date vs date: calendar day
  - datetime vs datetime: exact instant
  - datetime vs time: the datetime's **time of day** (so a timestamp `> 22:00` means “after 10 PM local time”)
  - datetime vs date: the datetime's **calendar date**
  - date vs time: not compared (the condition does not match)
- `between` for times wraps overnight: `22:00`–`06:00` matches 23:30 and 05:00, but not 12:00.
- Offset uses **Offset unit**: `number` (default) adds the raw amount to numeric values and does not shift date/time. `s` / `min` / `h` / `d` shift date/time by that duration. Time-of-day offsets wrap around midnight (`23:00` + 120 min → `01:00`). Numeric comparisons ignore time units and still add the raw number.
- Duration sensors (`device_class: duration`) are not clock times. `0:01:30` is parsed as 00:01:30 if you compare it as time; compare durations as numbers instead.
- Localized display strings (`24.08.2026`, `2 hours ago`) are not parsed. Type the raw HA value in the condition.

Example — red cell when `last_changed` is after 22:00 local time (the date is ignored):

```yaml
dyn_color:
  - conditions:
      - entity: binary_sensor.front_door
        attr: last_changed
        op: ">"
        val: "22:00"
    bg: "#ff5722"
```

Example — hide a row during a night window (wraps midnight):

```yaml
dyn_row_rules:
  - conditions:
      - entity: sensor.time
        op: between
        val: "22:00"
        val2: "06:00"
    visibility: hidden
```

Example — current clock is at least 30 minutes after a **time-only** alarm helper (the date part of a datetime helper is ignored here):

```yaml
dyn_color:
  - conditions:
      - entity: sensor.time
        op: ">="
        val_entity: input_datetime.alarm
        val_offset: 30
        val_offset_unit: min
```

## Metadata paths
Entity cells and rule conditions can use a metadata path. It is not limited to Home Assistant attributes:

- state-object fields such as `state`, `entity_id`, `last_changed`, `last_updated`, and `context`;
- entity attributes directly, for example `friendly_name`, `unit_of_measurement`, or nested paths like `attributes.brightness`;
- Home Assistant registry data: `area.*`, `device.*`, and `entity_registry.*`.

This lets you display an entity's area without creating a template sensor:

```yaml
rows:
  - cells:
      - type: entity
        value: sensor.bedroom_temperature
        attribute: area.name
        use_entity_unit: false
```

Common registry shortcuts are also exposed as `area_name`, `area_id`, `device_name`, and `device_id`.

## Templates
### Card-level (global) template
- Templates, in addition to standard HTML tags, support their own tag:  
  `<fcc row="3" col="5" />` - insert a specific cell.  
  `<fcc row="3" />` - insert a specific row.  
  `<fcc />` - insert the full table exactly as FCC would render it (handy for wrapping with your own CSS):

  ```html
  <style>
    /* custom styles for the whole table */
  </style>
  <fcc />
  ```

- Read any Home Assistant entity directly. It does not have to be a cell in this card:  
  `<fcc entity="sensor.living_room_temperature" />` — the entity state, without the unit.  
  `<fcc entity="sensor.living_room_temperature" unit />` — the same state with the entity unit. `unit="°C"` appends that text instead.  
  `<fcc entity="sensor.living_room_temperature" raw />` — the number with a dot and no thousands separator, ignoring the profile language. Use this wherever a comma would make the number invalid, for example in CSS. A tag without `raw` stays localized, so a temperature shown in a cell can keep its comma.  
  `<fcc entity="climate.living_room" attribute="current_temperature" />` — one attribute or metadata path. `attr` is an alias of `attribute`.  
  `<fcc entity="sensor.living_room_temperature" precision="1" />` — the same number with a fixed number of decimal places. `precision` works with `unit` and with `raw`.

  The visual editor edits this HTML in Home Assistant's code editor. Entity suggestions come from that editor. Cell and row custom CSS use the same editor.

  `attribute` also accepts a metadata path, such as `friendly_name`, `area.name`, or `device.name`. See [Metadata paths](#metadata-paths).

  The tag inserts plain text, so it can sit in the page or inside another tag:

  ```html
  Living room: <fcc entity="sensor.living_room_temperature" precision="1" />
  <img src="<fcc entity='camera.front_door' attribute='entity_picture' />" />
  ```

  A missing entity produces an empty string. A missing attribute produces `n/a`.

- If you want a non-fcc-table element to be dynamic (for example, a `<div>`), you can use the `mode="text"` attribute (alias `as="text"`) for a text-type cell. For example, you can set a dynamic rule like this:

  ```yaml
  - cells:
      - type: string
        value: "display: none;"
        align: left
        style:
          text_transform: ""
        dyn_color:
          - entity: light.hue_bulb
            attr: ""
            op: "="
            val: "on"
            overwrite: text
            text: "display: flex;"
  ```

  ```html
  <div style="<fcc mode='text' row='1' col='1' />">
    test
  </div>
  ```

### Per-cell templates
- Each cell can render its own HTML when `custom_template_enabled: true`.  
- The same `<fcc>` tag works inside a cell template; `row`/`col` numbering follows your YAML order (not the current sort order). `<fcc entity="..." />` and `<fcc entity="..." attribute="..." />` read any entity here too.  
- Use `mode="text"` (or `as="text"`) when you only want the plain text value of a cell (e.g., for `<img src="...">`).
- Custom CSS, dynamic rules, and actions defined on the referenced cells are preserved.

Example (two cells embedding each other and reusing an entity picture):

![Flex Cells Card](images/per-cell-templates.png)

```yaml
rows:
  - cells:
      - type: entity
        value: media_player.lg_webos_smart_tv
        align: center
        custom_template_enabled: true
        use_entity_unit: true
        entity_display: icon
        tap_action:
          action: toggle
        custom_template_html: |-
          this is <span style="color: red">cell</span> 1
          <br/>
          <fcc row="1" col="1" />
          <br />
          entity_picture as image:
          <br />
          <img src="<fcc row='1' col='1' as='text' />" />
        attribute: entity_picture
        style:
          background: "#f7ff85"
      - type: string
        value: aaaaaaaaa
        align: center
        style:
          background: "#b8fff3"
        custom_template_enabled: true
        custom_template_html: |-
          this is cell 2 with<br />content coming from cell 1
          <br/>
          <fcc row="1" col="1" />
          <br/>
          cell 2 content: <fcc row="1" col="2" />
          <br />
          This comes from row 2 col 2:
          <br />
          <fcc row="2" col="2" style="width: 100px; text-align: center; border: 1px dashed red;" />
  - cells:
      - type: string
        value: bbbbbbbbbbb
        align: left
        style:
          background: "#c2d4ff"
      - type: icon
        value: mdi:airplane
        align: right
        style:
          background: "#85ff93"
    dyn_row_rules: []
column_count: 2
card_padding: ""
overflow_x: true
header_from_first_row: false
freeze_header: false
freeze_first_column: false
zebra: false
narrow_breakpoint: ""
text_size: ""
cell_padding:
  top: 4
  right: 0
  bottom: 4
  left: 0
custom_template_enabled: false
custom_template_html: ""
type: custom:flex-cells-card
```

## Examples
  - [Temperature/Humidity](https://github.com/michalowskil/flex-cells-card/blob/main/examples/temperature-humidity-table/temperature-humidity.md) - a simple table divided into three groups, with sorting by the temperature column performed independently in each group. Here you'll find the simplest example of a dynamic rule that changes color to red when the temperature exceeds a specified value. [Read more...](https://github.com/michalowskil/flex-cells-card/blob/main/examples/temperature-humidity-table/temperature-humidity.md)  
  
    ![Temperature/Humidity](examples/temperature-humidity-table/images/dark_300.png)
    ![Temperature/Humidity](examples/temperature-humidity-table/images/light_300.png)
  - [Multifunction card (cell templates)](https://github.com/michalowskil/flex-cells-card/blob/main/examples/cell-templates/cell-templates.md) - this example shows how cell templates can be used. [Read more...](https://github.com/michalowskil/flex-cells-card/blob/main/examples/cell-templates/cell-templates.md)  
  
    ![Multifunction card](examples/cell-templates/images/dark_300.png)
    ![Multifunction card](examples/cell-templates/images/light_300.png)
  - [Media Player (global template)](https://github.com/michalowskil/flex-cells-card/blob/main/examples/media-player-template/media-player.md) - FCC template example (HTML, CSS). [Read more...](https://github.com/michalowskil/flex-cells-card/blob/main/examples/media-player-template/media-player.md)  

    ![Media Player template](examples/media-player-template/images/small_dark_300.png)
    ![Media Player template](examples/media-player-template/images/small_light_300.png)
  - [Batteries](https://github.com/michalowskil/flex-cells-card/blob/main/examples/batteries-table/batteries.md) - displaying the device's battery status. An example of using dynamic rules to overwrite an icon when an entity doesn't provide it correctly. [Read more...](https://github.com/michalowskil/flex-cells-card/blob/main/examples/batteries-table/batteries.md)  

    ![Batteries](examples/batteries-table/images/dark-charging-300.png)
    ![Batteries](examples/batteries-table/images/light-disconnect-300.png)
  - [Slider Lights (custom CSS)](https://github.com/michalowskil/flex-cells-card/blob/main/examples/slider-lights/slider-lights.md) - brightness control, on/off, display more-info. [Read more...](https://github.com/michalowskil/flex-cells-card/blob/main/examples/slider-lights/slider-lights.md)  

    ![Slider Lights](examples/slider-lights/images/dark-300.png)
    ![Slider Lights](examples/slider-lights/images/light-300.png)
  - [Cover (custom CSS)](https://github.com/michalowskil/flex-cells-card/blob/main/examples/cover/cover.md) - window blind control. [Read more...](https://github.com/michalowskil/flex-cells-card/blob/main/examples/cover/cover.md)  

    ![Cover](examples/cover/images/dark_open-300.png)
    ![Cover](examples/cover/images/light_closing-300.png)
  - [Fan](https://github.com/michalowskil/flex-cells-card/blob/main/examples/fan/fan.md) - fan speed control examples using a slider, speed buttons, custom CSS, and cell templates. [Read more...](https://github.com/michalowskil/flex-cells-card/blob/main/examples/fan/fan.md)  

    ![Fan](examples/fan/images/dark-300.png)
    ![Fan](examples/fan/images/light-300.png)
  - [Climate (global template)](https://github.com/michalowskil/flex-cells-card/blob/main/examples/climate-template/climate.md) - another example of an FCC template (HTML, CSS). [Read more...](https://github.com/michalowskil/flex-cells-card/blob/main/examples/climate-template/climate.md)  

    ![Climate template](examples/climate-template/images/dark-heat-300.png)
    ![Climate template](examples/climate-template/images/light-cool-300.png)
  - [Button lights (custom CSS)](https://github.com/michalowskil/flex-cells-card/blob/main/examples/button-lights/button-lights.md) - turning on/off lighting, setting color/brightness. [Read more...](https://github.com/michalowskil/flex-cells-card/blob/main/examples/button-lights/button-lights.md)  

    ![Button lights](examples/button-lights/images/dark-300.png)
    ![Button lights](examples/button-lights/images/light-300.png)
  - [Input controls](https://github.com/michalowskil/flex-cells-card/blob/main/examples/input-controls/input-controls.md) - this is only a presentation of the appearance of the FCC controls. [Read more...](https://github.com/michalowskil/flex-cells-card/blob/main/examples/input-controls/input-controls.md)  

    ![Input controls](examples/input-controls/images/dark-300.png)
    ![Input controls](examples/input-controls/images/light-300.png)
  - [Attribute editing controls](https://github.com/michalowskil/flex-cells-card/blob/main/examples/attribute-editing-controls/attribute-controls.md) - a presentation of controls available in Attribute editing (service), including select, buttons, slider, number, stepper, switch, color, and text controls. [Read more...](https://github.com/michalowskil/flex-cells-card/blob/main/examples/attribute-editing-controls/attribute-controls.md)  

    ![Attribute editing controls](examples/attribute-editing-controls/images/dark-300.png)
    ![Attribute editing controls](examples/attribute-editing-controls/images/light-300.png)
  - [Hue and saturation (simple global template & custom CSS)](https://github.com/michalowskil/flex-cells-card/blob/main/examples/hue-saturation/hue-saturation.md) - an example of using sliders to control hue and saturation. It also demonstrates how to use presets for lighting. [Read more...](https://github.com/michalowskil/flex-cells-card/blob/main/examples/hue-saturation/hue-saturation.md)  

    ![Hue saturation](examples/hue-saturation/images/dark-on-300.png)
    ![Hue saturation](examples/hue-saturation/images/light-on-300.png)
  - [Sports table](https://github.com/michalowskil/flex-cells-card/blob/main/examples/sports-table/sports-table.md) - tracking sports data using auto-entities and TeamTracker. [Read more...](https://github.com/michalowskil/flex-cells-card/blob/main/examples/sports-table/sports-table.md)  

    ![Sports table](examples/sports-table/images/dark-300.png)
    ![Sports table](examples/sports-table/images/light-300.png)  
  - [Camera](https://github.com/michalowskil/flex-cells-card/blob/main/examples/camera/camera.md) - here you'll find the simplest example displaying the camera image across the entire card, as well as two examples with additional buttons/information overlaid on the camera image. [Read more...](https://github.com/michalowskil/flex-cells-card/blob/main/examples/camera/camera.md)  

    ![Camera](examples/camera/images/dark1-300.png)
    ![Camera](examples/camera/images/light2-300.png)  

  - [Select (custom CSS & cell template)](https://github.com/michalowskil/flex-cells-card/blob/main/examples/select/select.md) - list example. Appearance styled after the "Mushroom Select Card". [Read more...](https://github.com/michalowskil/flex-cells-card/blob/main/examples/select/select.md)  

    ![Select](examples/select/images/dark-300.png)
    ![Select](examples/select/images/light-300.png)
  - [AV receiver (global template & custom CSS)](https://github.com/michalowskil/flex-cells-card/blob/main/examples/av-receiver/av-receiver.md) - media player card for an AV receiver, with power, volume, source, sound mode, presets, and a subwoofer switch. The controls below the header are hidden when the receiver is off. [Read more...](https://github.com/michalowskil/flex-cells-card/blob/main/examples/av-receiver/av-receiver.md)  

    ![AV receiver](examples/av-receiver/images/dark-300.png)
    ![AV receiver](examples/av-receiver/images/light-300.png)
  - [Dynamic color and size](https://github.com/michalowskil/flex-cells-card/blob/main/examples/dynamic-color-and-size/dynamic-color-and-size.md) - temperature bars scaled to the highest reading. One example colors the bar from the temperature, the other uses dynamic rules. [Read more...](https://github.com/michalowskil/flex-cells-card/blob/main/examples/dynamic-color-and-size/dynamic-color-and-size.md)

    ![Dynamic color and size](examples/dynamic-color-and-size/images/dynamic-color-and-size-dark-300.gif)
    ![Dynamic color and size](examples/dynamic-color-and-size/images/dynamic-color-and-size-light-300.gif)
  - [Home overview](https://github.com/michalowskil/flex-cells-card/blob/main/examples/home-overview/home-overview.md) - weather, room temperatures with charts, lights toggled from the room name, motion indicators, bedroom cover position, and power in one template card. [Read more...](https://github.com/michalowskil/flex-cells-card/blob/main/examples/home-overview/home-overview.md)

    ![Home overview](examples/home-overview/images/dark-300.png)
    ![Home overview](examples/home-overview/images/light-300.png)

## Translations
If you'd like to help translate FCC editor, or improve an existing translation, please do so! You don't have to translate everything - just one string will do - and it's not difficult.

Quick start for translators:
- [Open the Crowdin project](https://crowdin.com/project/flex-cells-card/) and log in.
- Pick your language (or request it if it's missing - note that the ```Request New Language``` button **doesn't work**, so you have to let me know via [forum](https://community.home-assistant.io/t/new-lovelace-card-flex-cells-card/919780) or [GitHub](https://github.com/michalowskil)).
- Translate a few strings in any language and save - partial translations are welcome.
- Finally, **apply the ```Unsaved Translations``` filter to each edited language, and if anything displays there, save it. Any unsaved translations will not be included in the project!**

## Auto-entities
Experimental feature! I do not plan to evolve it to parity with full FCC. With [auto-entities](https://github.com/thomasloven/lovelace-auto-entities) you lose:
- per-row features (separators, `merge_columns`, `dyn_row_rules`, custom row CSS/classes, row-level actions),
- mixed/multi-row layouts (e.g., custom headers, separators between groups),
- the FCC visual editor (you see the [auto-entities](https://github.com/thomasloven/lovelace-auto-entities) editor; the row template is YAML-only).

FCC accepts an `entities` array (e.g., from [auto-entities](https://github.com/thomasloven/lovelace-auto-entities)). If `entities` is present, FCC builds rows from it; classic `rows` keep working as before. Control the generated table with `entity_row_template` (optional `header` and `cells`). Tokens: `@entity`, `@friendly_name`, `@name`, `@state`, `@attr:<attribute>`, `@icon`, `@area_name`, `@area_id`.

Example with auto-entities:
```yaml
type: custom:auto-entities
card_param: entities
card:
  type: custom:flex-cells-card
  entity_row_template:
    header:
      - type: string
        value: Icon
      - type: string
        value: Name
      - type: string
        value: State
    cells:
      - type: entity
        value: "@entity"
        entity_display: icon
      - type: string
        value: "@friendly_name"
      - type: entity
        value: "@entity"
  column_count: 3
filter:
  include:
    - domain: light
```

## Date and Time Format Tokens

These tokens can be used in **Date/Time format & Text override** fields. The examples below use this raw value:

```text
2026-04-05T13:03:07
```

Relative examples assume the current time is `2026-04-05T14:34:37` and the locale is English, so the raw value is `1 hour 31 minutes 30 seconds` in the past. Relative output uses the Home Assistant language when available, then falls back to the browser locale.

| Token | Description | Example output |
|---|---|---|
| `RAW` | Outputs the original unformatted value exactly as it was read. | `2026-04-05T13:03:07` |
| `YYYY` | Outputs the four-digit year. | `2026` |
| `YY` | Outputs the two-digit year. | `26` |
| `MMMM` | Outputs the localized full month name. | `April` |
| `MM` | Outputs the month number with a leading zero. | `04` |
| `M` | Outputs the month number without a leading zero. | `4` |
| `DD` | Outputs the day of month with a leading zero. | `05` |
| `D` | Outputs the day of month without a leading zero. | `5` |
| `HH` | Outputs the 24-hour clock hour with a leading zero. | `13` |
| `H` | Outputs the 24-hour clock hour without a leading zero. | `13` |
| `hh` | Outputs the 12-hour clock hour with a leading zero. | `01` |
| `h` | Outputs the 12-hour clock hour without a leading zero. | `1` |
| `AMPM` | Outputs the uppercase 12-hour period marker. | `PM` |
| `ampm` | Outputs the lowercase 12-hour period marker. | `pm` |
| `mm` | Outputs minutes with a leading zero. | `03` |
| `m` | Outputs minutes without a leading zero. | `3` |
| `ss` | Outputs seconds with a leading zero. | `07` |
| `s` | Outputs seconds without a leading zero. | `7` |
| `REL` | Outputs a localized elapsed duration with up to two units and no past/future direction. | `1 hour 31 minutes` |
| `REL_SHORT` | Outputs a localized short elapsed duration with up to two units and no past/future direction. | `1h 31m` |
| `REL_SHORT_AGO` | Outputs the same precise short duration as `REL_SHORT`, with localized past/future direction. | `1h 31m ago` |
| `REL_SHORT_ROUNDED` | Outputs a rounded one-unit short duration with no past/future direction. | `2h` |
| `REL_SHORT_AGO_ROUNDED` | Outputs a rounded one-unit short duration with localized past/future direction. | `2h ago` |
| `[literal text]` | Outputs text inside brackets literally, without parsing it as tokens. | Pattern `[Updated: ]YYYY[-]MM[-]DD` gives `Updated: 2026-04-05` |

## Changelog
- v0.36.0 (Pre-release) —
  - Optional freeze of the header row and the first visible column. `freeze_header` and `freeze_first_column` are off by default. Both work only when the first row is used as a header. `freeze_header` scrolls the table inside the card; if `max_height` is empty, the default is `70vh`. Merged rows and separators stay full width.
  - `<fcc entity="sensor.temperature" precision="1" />` can set a fixed number of decimal places. `precision` works with `unit`, `raw`, and `attribute`.
  - Header cells can use a custom cell template, the same way body cells can.
  - Dynamic row rules can color the header row. A cell rule still wins over the row color. Hiding the whole header row stays off.
  - Chart cells (and dynamic rules that overwrite a cell with a chart) can now plot an entity attribute instead of its state, using an optional attribute path (for example `current_temperature` or `a.b[0].c`). The visual editor suggests entity attributes with numeric values listed first. Charts without an attribute keep using the lightweight state-only history query.
- v0.35.0 —
  - New cell type: chart. One entity's history, drawn as an area, a line, steps, or bars. The period and the height belong to the cell and have no maximum.
  - The chart can add a break on a missing reading, a scale rounded to even numbers, an average line, any number of reference lines (each with a value, color, thickness, stroke, a choice to stretch the scale to that value, and a choice to draw the line under or above the chart), the latest value with its difference from the start of the period, a pointer tooltip, and vertical and horizontal scales.
  - Background, fill under the line, and line color are separate.
  - The chart uses the cell's tap, hold, and double-tap actions. A dynamic rule can overwrite the cell with a chart.
  - History stays in memory for the page. Only the stretch that is not loaded yet is fetched. The last reading before the period is kept for the left edge of the line.
- v0.34.0 —
  - A template can show an entity state or attribute with `<fcc entity="sensor.temperature" />` and `<fcc entity="sensor.temperature" attribute="battery" />` (`attr` is an alias). The entity does not have to be a cell. The state has no unit unless the tag sets `unit` (entity unit) or `unit="°C"` (that text). `attribute` also accepts a metadata path such as `area.name`. `raw` writes the number with a dot and no thousands separator, so a comma does not break the number, while the rest of the card stays localized.
  - Card and cell templates, and cell and row custom CSS, use Home Assistant's code editor in the visual editor. Templates get the same entity suggestions as the YAML editor. The editor can be resized and opened fullscreen. Template and CSS text uses the theme text color, because the editor has no HTML or CSS coloring.
- v0.33.0 —
  - Climate entities can open more-info on temperature or humidity, when the climate supports humidity.
  - Cover and valve entities can open more-info on position or buttons, when the entity supports both.
  - Entities can open more-info on info, history, related, or details.
- v0.32.0 —
  - Vertical swipes leave slider values unchanged. On some sliders this already worked, on others a vertical swipe still changed the value. Taps without movement still set them.
  - When a control shows its value as a separate text, that text is clickable. With no tap action it opens the entity more-info. Setting hold and/or double-tap does not remove that tap. On a switch, the label still toggles the checkbox unless tap or hold is set; then the label runs those actions, and the checkbox itself still toggles.
  - Hue and saturation swatches can open one of three views, when the entity supports it: brightness, the color wheel, or color temperature.
  - Light entities can open more-info on one of three views, when the light supports it: brightness, the color wheel, or color temperature.
- v0.31.0 —
  - On sliders, the +/- buttons are chosen from one list: none, on both sides of the slider, left of the slider, or right of the slider. This applies to **attribute editing** and to **Show control** for `input_number` and `number`.
  - **Show value** replaces the old "show the number on the right" checkbox. You can put the number on either side of the slider, next to the +/- buttons, between the buttons, or hide it. With no +/- buttons, **Show value** only offers left of the slider, right of the slider, or hidden.
  - **Show control** for `input_number` and `number` can hide the slider. The + and − buttons stay, and **Show value** then offers only visible or hidden. The button layout appears only when that number is visible.
  - In box mode, **Show control** can add + and − buttons around the number field: none, on both sides of the field, left of the field, or right of the field.
  - For a checkbox in **Show control** (`input_boolean` and `switch`), **Show value** can put the state on the left or the right of the checkbox. Leave it hidden to keep the checkbox alone.
  - Attribute editing uses the same **Show value** list for the number box, hue slider, saturation slider, and switch: left, right, or hidden.
  - A stepper can hide the number and leave only the + and − buttons.
  - The **Service field** suggestions now look the same as the **Metadata path** list.
  - A cell template now lines up an inserted cell with the text around it, the same way the card template does.
  - The button that removes a dynamic rule now says which rule it removes, for example **Delete rule 1**.
- v0.30.0 —
  - The **Metadata path** field in the visual editor now shows a suggestion list on all devices. Tested on Windows (Firefox, Chrome, Edge) and Android (Companion App, Firefox, Chrome).
  - Select lists on the card (Show control and Attribute editing) stay inside the cell when an option name is very long, instead of overflowing off the card.
- v0.29.0 —
  - Dynamic rules can now compare **time**, **date**, and **datetime** values (`>`, `>=`, `<`, `<=`, `=`, `!=`, `between`), including Home Assistant `HH:MM[:SS]` / `YYYY-MM-DD` / `YYYY-MM-DD HH:MM:SS`, ISO-8601, and unix timestamps.
  - Datetime vs time compares the time of day; datetime vs date compares the calendar day. `between` for times wraps overnight (e.g. `22:00`–`06:00`).
  - Date/time reference offsets use an explicit unit (number, seconds, minutes, hours, days). **Number is the default**: it adds a raw numeric offset and leaves date/time unchanged. Time units wrap around midnight for time-of-day values.
- v0.28.0 —
  - Dynamic rules can now compare a value with another entity selected directly in the visual editor.
  - The editor now shows **Reference value** for regular comparisons and separate **Reference min** / **Reference max** sections for `between`.
  - Reference values can use metadata paths and offsets, for example comparing a room dew point with a supply temperature minus 2 degrees.
- v0.27.0 —
  - Added Home Assistant registry metadata for entity cells, including `area.*`, `device.*`, `entity_registry.*`, plus `@area_name` / `@area_id` tokens for auto-entities.
- v0.26.0 —
  - Added **step controls**: attribute-editing sliders and native `input_number` / `number` sliders can show optional `+/-` buttons with configurable button position; attribute editing also supports `control: stepper`, which renders `- value +` without a slider.
  - Added **number box for attribute editing**: `control: number` renders a numeric input and sends the value when the field is committed.
  - Added **text box for attribute editing**: `control: text` renders a text input and sends the value when the field is committed.
  - Added **select control for attribute editing**: `control: select` can render dropdown options from a configured attribute path (for example `source_list`) and call the configured service/field with the selected value.
  - Added **select buttons for attribute editing**: `control: buttons` uses the same options/service/field setup as `select`, but renders short option lists as buttons.
  - Added **`REL_SHORT_AGO`** token, using the same precise duration as **`REL_SHORT`** while adding the localized past/future direction.
  - Added **`REL_SHORT_ROUNDED`** and **`REL_SHORT_AGO_ROUNDED`** tokens for rounded one-unit relative times, e.g. values over 60 seconds are shown in minutes instead of appending seconds.
  - Added **`AMPM`** and **`ampm`** tokens for 12-hour time formats.
  - Improved relative time tokens by treating values within 2 seconds of the current time as `now`, avoiding brief clock-skew jumps such as `1s → now → 1s`.
- v0.25.0 —
  - Added **camera entity display modes: `camera_stream` and `camera_snapshot`**, also usable in dynamic rules.
  - Added per-card `camera_snapshot_ttl_ms` plus per-cell override to control snapshot refresh/caching (default 5000 ms).
  - Added optional sizing for camera cells via `camera_height` (px number, e.g., `200`) or `camera_aspect` (e.g., `16:9` or `16/9`), also available in the visual editor.
  - Added **per-action confirmation dialogs** for tap, hold, and double-tap actions, with separate title and message fields.
  - Fixed missing visual editor text fields on Home Assistant 2026.5+ by replacing the removed `ha-textfield` dependency with an FCC-owned text field component.
  - Fixed localized entity state formatting for both select option lists and dynamic `overwrite: entity`.
  - Improved the card editor visuals.
- v0.24.0 —
  - Added **custom HTML templates for each cell**. You can embed the same or different FCC cells using `<fcc row="x" col="y" />` while preserving actions, dynamic rules, and custom CSS. This allows you to place more than one element in a single cell.
  - Fixed **row/col recalculation for `<fcc>` tags** (and sort column numbers) when rows/columns are reordered or deleted in the visual editor.
  - Fixed ghost clicks on mobile after `navigate`/`url` actions by suppressing the first synthetic click for a short window.
- v0.23.0 —
  - Updated visual editor dropdowns to the new MD3 `ha-select` API (uses `.options`).
  - Fixes broken select menus on the latest Home Assistant Core.
  - **Requires Home Assistant Core ≥ 2026.2 (MD3 frontend); older cores are not supported by this editor version.**
- v0.22.0 —
  - Added optional **text field and icon color picker for dynamic "Overwrite with icon" rules** (both optional).
  - **Entity states now show the same translated labels as built-in HA cards** (no more raw "on/off"), while dynamic rules still use the original raw value so your conditions keep working.
  - Fixed entity icon color defaulting to Home Assistant icon color when no state-specific color was provided.
  - Fixed number inputs (box mode) so they stay stable while you type and only send changes after you finish or use the arrows, matching default HA cards; for whole-number steps the displayed value no longer shows a trailing ".0".
- v0.21.0 —
  - Added experimental `entities` support (auto-entities/monster-card style) with `entity_row_template` and token substitution; legacy `rows` remain unchanged.
  - Added **Italian translation**, thanks to [echopage1964](https://github.com/echopage1964).
- v0.20.0 —
  - Added **sliders for hue and saturation**.
  - Integrating FCC with crowdin.com.
- v0.19.0 —
  - Added proper ***ha-card wrapper*** and removed the custom border so the card behaves like a normal Lovelace card (e.g., looks correct inside vertical-stack-in-card). Kept the "card" class intact, so any existing CSS targeting it should still work.
  - Added ***RAW token*** to "Date/Time format & Text override" so you can inject the unformatted value; e.g., set the format to "[light is: ]RAW" to render "light is: on".
  - Fixed FCC template parsing to only consider "mode/as" attributes for "text" mode and accept row/column values ​​in single quotes.
- v0.18.0 —
  - Added **attribute editing using slider and switch**.
- v0.17.0 —
  - **Added "AND/OR" logical operators** in dynamic rules.
  - Added new fields in dynamic cell rules for the "Overwrite with entity/metadata" option: Date/Time format & Text override, Entity display, Rescale.
  - Fixed an issue related to changing the number of columns and the disappearance of unsaved dynamic rules.
  - Fixed an issue related to the column width for the "auto" value.
- v0.16.0 —
  - Added **advanced copy and paste** of table configuration.
- v0.15.0 —
  - Added **custom HTML templates**.
  - Added **custom CSS** for cells and rows (also works in templates), "card_mod" is no longer needed!
  - Added **new domains**. The existing list of domains (input_boolean, input_number, input_select, input_button, input_datetime, input_text) that the editor considers as "input controls" has been expanded with new ones: **switch, number, select, button, datetime, date, time, text**.
  - Added **REL and REL_SHORT tokens** in the "Date/Time format & Text override" field, they return a localized description of the time elapsed (full and short).
  - Added support for "mode" variable for input_number. Now you can render a box in addition to the slider.
  - Added ability to hide values next to the slider (input_number).
  - Improved "Nothing" behavior in "Tap & Hold Actions".
  - Fixed separator width when breakpoint hides column.
  - Improved clickable area on "Show control" and "Use unit from entity" labels.
- v0.14.0 —
  - Added **column merging**.
  - Added entity/metadata overrides.
- v0.13.0 —
  - Added **separators** and **sorting by groups**.
  - Added **dynamic rules for the entire row**.
- v0.12.0 —
  - Added **metadata** (instead of attributes), now we have access to all data.
  - Improved "_Text size (default)_" in the main settings, it no longer affects icon size.
  - Added icon size settings (entity-derived icon).
  - Changed "_Date/Time format_" to "_Date/Time format & Text override_". Now we can override the entity value even if it doesn't contain a date/time.
  - Minor visual improvements.
- v0.11.0 —
  - Added use of **system-assigned icons and colors** for entities.
  - Changed the decimal separator to use the system settings.
  - Disabled the default underline for entities.
- v0.10.0 —
  - Added **dynamic sorting by single or multiple columns**.
  - Added a "tips & tricks" section to the readme.md.
  - Fixed the dropdown list display in dynamic rules.
- v0.9.0 —
  - Added **German translation**, thanks to [Olli](https://community.home-assistant.io/u/olli.dev/summary) and [Thomas](https://github.com/tmycgn).
  - Added displaying an icon on the input_button if configured.
  - Added ability to select a background color without the need for dynamic rules.
- v0.8.0 —
  - Added **formatting for input_datetime**.
- v0.7.0 —
  - Added **controls for input types**: boolean, number, select, button, datetime, text.
  - Added "Appearance & Style" section in the card editor for easier navigation.
- v0.6.0 —
  - Added **dynamic icons**.
- v0.5.0 —
  - Added **dynamic coloring/hiding/masking**.
  - Minor visual improvements.
- v0.4.0 —
  - Added **entity attributes** with per-attribute **rescaling** (Input/Output min/max).
  - Fixed tap & hold so secondary actions (e.g., setting brightness) work alongside the primary action.
  - Fixed header/last row background overflow when card padding is set to `0`.
- v0.3.0 — 
  - Added **inline color picker** with live preview.
- v0.2.0 —
  - Added per-cell actions: **tap / hold / double-tap**.
- v0.1.x —
  - First basic release of the card.

## Screenshots

![Flex Cells Card](images/fcc-config-1.png)
![Flex Cells Card](images/fcc-config-2.png)
![Flex Cells Card](images/fcc-config-3.png)
![Flex Cells Card](images/fcc-config-4.png)

## Example YAML
```yaml
type: 'custom:flex-cells-card'
```
