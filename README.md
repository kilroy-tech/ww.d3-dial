# D3 Dial

A webwidget skeleton displaying an animated gauge. Without a configured value
it shows a sample, not live measurement data; the accessible gauge label identifies
it as a sample. The widget loads
D3 7.9.0 from Kilroy's `kilroy.utils` public library.
The layout adapts to the available iframe size, including 160×160 pixels;
at very small sizes or with long text, the content may scroll.

Launch on the group's private swarm:

```text
http://localhost:3000/kilroypublic/webwidgets/d3-dial/index.html?{{bootstrap_args_private}}
```

Use the running Kilroy server's origin if it differs from `localhost:3000`.
The launcher can alternatively use `swarm_mode: "private"`. Private launch
requires an appropriately configured group and matching agent pipeline.

## Launch settings

Pass these query parameters directly in the URL or as `additional_search_args`
when using the launcher:

| Setting | Default | Description |
| --- | --- | --- |
| `id` | Kilroy widget alias | Dial ID for targeting; no spaces or `*` |
| `title` | `Measurement` | Nonempty gauge title |
| `min` | `0` | Finite lower bound |
| `max` | `100` | Finite upper bound, greater than `min` |
| `units` | empty | Displayed units |
| `value` | sample | Finite initial value within the range |
| `theme` | `dark` | `dark` or `light` |
| `tickLabels` | `false` | Show intermediate tick labels when they fit (`true` or `false`) |

For example, `additional_search_args` can be
`{"title":"Temperature","min":-10,"max":40,"units":"°C","value":22,"theme":"light"}`.
For a Fahrenheit preview, pass `{"units":"°F"}` (or append
`&units=%C2%B0F` after the bootstrap marker in the URL).
Invalid or repeated settings are reported rather than silently corrected. A
sample value is placed at 68% of the configured range.
Intermediate labels are omitted where they would overlap, repeat after
formatting, or be too small to read.
The digital value is rounded to one decimal place without changing the
underlying measurement. Tick marks use rounded intervals; narrow ranges can
use fractional intervals, and endpoints remain at the configured bounds.

## Saved settings

The dial saves its ID and current configuration with the WebWidget SDK, scoped
to its widget instance. On first launch, URL arguments and defaults initialize
the saved state. On reload, saved state takes precedence over URL arguments.
Changes made through swarm commands are saved as they are applied. A new widget
instance has its own separate state.

The SDK can hide storage read failures by returning its fallback value. An empty
read is therefore treated as a new configuration, as requested. Save requests
are serialized and checked by reading the state back; detectable failures are
shown in the widget.

## Instance IDs and targeting

Each dial displays its ID. Set `id` to a distinctive name through the URL or
`additional_search_args`; otherwise the dial uses its Kilroy-assigned widget
alias. Choose a different custom ID for each dial on the same swarm: the widget
cannot detect IDs reused by other instances.

## Swarm commands

Every command requires the target ID as its first argument. Matching is
case-insensitive and requires the complete ID; missing, different, or wildcard
IDs are ignored. Commands sent by the AI through the bridge use the `/wa`
prefix, for example `/wa /ww.d3-dial.value Kitchen 72`.

The info button beside the connection LED sends the same help response as
`/ww.d3-dial.help <id>`. It is available when the widget is ready and connected.
The response goes to the widget's configured swarm; use private mode for the
private swarm.

| Command | Behavior |
| --- | --- |
| `/ww.d3-dial.help <id>` | Return agent-oriented launch and command help |
| `/ww.d3-dial.get <id>` | Read the saved state from SDK storage |
| `/ww.d3-dial.set <id> <JSON object>` | Atomically update multiple settings |
| `/ww.d3-dial.title <id> <text>` | Set a nonempty title |
| `/ww.d3-dial.range <id> <min> <max> [value]` | Set bounds and optionally a value atomically |
| `/ww.d3-dial.units <id> [text]` | Set units; omit text to clear them |
| `/ww.d3-dial.value <id> <number>` | Set a value within the current range |
| `/ww.d3-dial.theme <id> <dark\|light>` | Set the theme |
| `/ww.d3-dial.ticklabels <id> <true\|false>` | Enable or disable intermediate tick labels |

Bounds and values must be finite, `min` must be less than `max`, and the value
must be in range. For a configured value outside a new range, include a valid
replacement in the range command. A sample is recalculated when its range
changes; setting a value replaces the sample with configured data.

For example:

```text
/wa /ww.d3-dial.set Kitchen {"title":"Temperature","min":-10,"max":40,"value":22,"units":"°C","theme":"light","tickLabels":true}
/wa /ww.d3-dial.get Kitchen
```

The JSON update may contain any combination of `title`, `min`, `max`, `units`,
`value`, `theme`, and `tickLabels`. Use JSON numbers for bounds and value, a
boolean for `tickLabels`, and strings for the other settings. Unspecified
settings are preserved. Unknown fields, incorrect types, and invalid combined
settings reject the entire update. The ID and sample indicator cannot be set
through this command; supplying a value replaces the sample.

Addressed commands return `/wa D3 Dial operation result (not a new command): `
followed by JSON containing `id`, `command`, `status` (`OK` or `ERR`), and
`message`. A successful `get` also includes a `settings` object with the
stored `version`, `id`, and `configuration`, including its `sample` indicator.
It also includes a read-only `pdAlias` alongside `settings`: the current
server-side process diagram alias, distinct from the dial's target ID. It is
`null` on native hosts, which have no server-side widget PDI. It cannot be set.
It reads storage after earlier queued saves, rather than returning an in-memory
copy. Help includes launch settings and command syntax. A send
acknowledgment is not proof of delivery; the deployed pipeline must support the
appropriate private-swarm routing.

The status LED indicates local widget transport state, not confirmed swarm
membership; its tooltip and accessible label describe the state.
