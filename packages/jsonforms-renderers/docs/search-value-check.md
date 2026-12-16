# Checking `x-search` values (`useSearchErrors`)

Schema validation checks a fixed dropdown: an `enum` or `oneOf` lists its options in the schema, so AJV rejects any other value. An `x-search` field's options come from its `SearchService`, and its schema only says `type: "string"` (or `{ value, label }`), so AJV accepts any value.

SearchSelectControl only offers the service's options, but a value can reach the field without a pick: an `XmlControl` with `writeTo` writes whatever the document holds, and an app can load a form with saved data the service no longer returns. `useSearchErrors` checks those values with the field's own service and reports the ones it doesn't know, as errors JSON Forms shows on the field.

## Using it

Call it with the form's schema and its current data, inside the `SearchServiceProvider` the form's controls use. Pass `errors` to `<JsonForms>` as `additionalErrors`, and treat the form as invalid while there are any or while `pending` is true:

```tsx
import { useSearchErrors } from '@opennsw/jsonforms-renderers'

const { errors, pending, retry } = useSearchErrors(schema, data, { translate })
const canSubmit = ajvErrors.length === 0 && errors.length === 0 && !pending

<JsonForms schema={schema} data={data} additionalErrors={errors} /* … */ />
```

JSON Forms resets its data to the `data` prop whenever `additionalErrors` changes. `errors` stays the same array until the errors change, so an edit that leaves them as they were doesn't cause a reset. When they do change, give JSON Forms the data the form holds at that moment, or edits made since the last reset are lost.

Pass `useSearchErrors` that same data object, and a new one only when the form changes, such as the object JSON Forms gives `onChange` kept in state. Don't build it afresh on each render, as `{ ...data }` or an inline object does: see [Lookups](#lookups).

## What it checks

A field is checked by calling its service's `resolve(value, params)`, with the `params` SearchSelectControl builds: `x-search.params` and the current `dependsOn` values. A `dependsOn` field whose parent isn't set yet is checked without that parent.

| The field holds                                                                    | Result                        |
| ---------------------------------------------------------------------------------- | ----------------------------- |
| A value `resolve` returns an option for                                            | Valid                         |
| A value `resolve` returns nothing for                                              | `notFound`                    |
| Object mode: a label that isn't the option's name as `displayTemplate` presents it | `notFound`                    |
| Object mode: no label                                                              | Only the value is checked     |
| A value whose lookup hasn't answered yet                                           | `pending: true`, no error yet |
| A value whose `resolve` throws or rejects                                          | `lookupFailed`                |
| No value, or an empty one such as `{ "value": "" }`                                | Not checked                   |
| A service that isn't registered, or has no `resolve`                               | Not checked                   |

The label must match exactly, case included: the control stores the option's name when it's picked, so any other label didn't come from a pick.

A multi-select gets one error, at the array, if any of its items fails. Each row of an array gets its own error, at its own path.

Fields are found through `properties` and array `items`, and through `oneOf`, `allOf`, `anyOf`, `then` and `else`, searched in that order as JSON Forms does, so a field declared in more than one is checked with the declaration its control renders. Where that first declaration has no `x-search`, the control is a plain field and the value isn't checked, even if `x-search` is declared at the same path later or in a combinator on the field itself. A multi-select's items are checked only as part of the multi-select, even where they are declared again. A `$ref` isn't followed.

## `resolve` and `dependsOn`

`resolve` receives the same `params` as `search`, `dependsOn` values included. To have a value outside its parent's scope reported, a service's `resolve` must apply them as `search` does and return nothing for such a value.

## Lookups

Answers are kept per service, value and params, so a value is looked up once however often the form changes. A lookup that failed is tried again, and its error stays shown until the new answer arrives:

- the next time `data` changes,
- when the browser comes back online, for a lookup that failed while the network was down,
- when the host calls `retry()`, such as from a Retry button beside the error, or before submitting. That covers a service that failed while the network stayed up.

`retry` is the same function on every render.

A change is told by the `data` object, not its content. A new object with the same content counts as a change, so data built afresh on each render has a failed lookup retried on every render, for as long as the service fails.

## The error

Each error is shaped like an AJV error:

```jsonc
{
  "instancePath": "/items/0/country",
  "schemaPath": "#/properties/items/items/properties/country/x-search",
  "keyword": "x-search",
  "params": { "reason": "notFound" }, // or "lookupFailed"
  "message": "Choose one of the options in the list.",
  "parentSchema": {
    /* the field's schema */
  },
  "data": { "value": "XX" },
}
```

### Wording

The message comes from `SEARCH_MESSAGES`, looked up through the `translate` option as `search.notFound`, `search.notFoundMulti` (a multi-select's unknown value: "Choose only options in the list.") and `search.lookupFailed`. Pass the form's JSON Forms translator to word it in the form's language.

`schemaPath` ends in the `x-search` keyword, so a form's `x-error-message` on the node that carries `x-search` replaces the message, for both reasons, in an app that applies [`schemaErrorMessage`](error-messages.md#for-apps). On a multi-select, that node is the array's `items`.
