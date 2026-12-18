import { useEffect, useState } from "react";

import { Button } from "./components/ui/button.js";
import {
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
  ComboboxTrigger,
  ComboboxValue,
} from "./components/ui/combobox.js";
import { fetchAnswer } from "./fetchAnswer.js";

/**
 * A model of the AI server, as the route `/models` gives it: its ID for a
 * request, its name for the user, its company, and its group. The groups
 * come in this sequence: `built-in` (the models of the server), `tested`
 * (the models of the AI Gateway that the evals of the package use), and
 * `gateway` (each other fitting model of the AI Gateway, by company).
 */
type Model = {
  id: string;
  name: string;
  creator: string;
  group: "built-in" | "tested" | "gateway";
};

/** A group of the list: its heading, and its models. */
type ModelGroup = { value: string; items: Model[] };

/** The model of the next request of this page (see `ModelSelect`). */
let chosen: string | undefined;

/**
 * The ID of the model that the user chose, for the body of each request.
 * Before the list of models arrives, it is `undefined`, and the server
 * refuses a request.
 */
export function chosenModel(): string | undefined {
  return chosen;
}

/**
 * A list of the models of the AI server, for the requests of the chat and of
 * the AI menu. The list starts with the short list of the server: its
 * built-in models and the tested models of the AI Gateway. The field at the
 * top of the list searches all models, also the other models of the
 * gateway, by name or company. The first model of the server is the choice
 * until the user chooses a different one. A new choice applies to the next
 * request, also in a chat that already has requests. During a run the list
 * is locked, thus each model call of one run uses the same model.
 */
export function ModelSelect(props: {
  /** The address of the list of models of the AI server. */
  url: string;
  disabled: boolean;
}) {
  const [models, setModels] = useState<Model[] | "loading" | "network-error">(
    "loading",
  );
  const [value, setValue] = useState<Model | null>(null);

  useEffect(() => {
    let current = true;
    void loadModels(props.url).then((result) => {
      if (!current) {
        return;
      }
      if (result.error !== undefined) {
        setModels(result.error);
        return;
      }
      setModels(result.models);
      const first = result.models[0];
      chosen = first?.id;
      setValue(first ?? null);
    });
    return () => {
      current = false;
    };
  }, [props.url]);

  if (models === "network-error") {
    return (
      <span role="alert" className="text-destructive text-xs">
        The list of models did not load. Make sure that the AI server runs.
      </span>
    );
  }
  if (models !== "loading" && models.length === 0) {
    return (
      <span role="alert" className="text-destructive text-xs">
        The AI server has no model: it has no API key of a provider.
      </span>
    );
  }
  // The "Combobox in Popup" form of the combobox of shadcn: a button opens
  // the list, and the search field is at the top of the list.
  return (
    <Combobox
      items={models === "loading" ? [] : groupsOf(models)}
      value={value}
      onValueChange={(next: Model | null) => {
        if (next !== null) {
          chosen = next.id;
          setValue(next);
        }
      }}
      itemToStringLabel={(model: Model) => model.name}
      isItemEqualToValue={(model: Model, selected: Model) =>
        model.id === selected.id
      }
      filter={(model: Model, query: string) =>
        `${model.name} ${model.creator}`
          .toLowerCase()
          .includes(query.toLowerCase())
      }
      autoHighlight
      disabled={props.disabled || models === "loading"}
    >
      {/* The look of the model select of AI Elements: a ghost button in the
          bar of the prompt input. `max-w-44`: in a narrow chat column, the
          list and Send fit on one line; the open list shows the full names. */}
      <ComboboxTrigger
        aria-label="Model"
        render={
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground max-w-44 min-w-0 font-normal"
          />
        }
      >
        <span className="truncate">
          <ComboboxValue placeholder="Loading the models" />
        </span>
      </ComboboxTrigger>
      <ComboboxContent className="w-72">
        <ComboboxInput showTrigger={false} placeholder="Search the models" />
        <ComboboxEmpty>No model has this name or company.</ComboboxEmpty>
        <ComboboxList>
          {(group: ModelGroup) => (
            <ComboboxGroup key={group.value} items={group.items}>
              <ComboboxLabel>{group.value}</ComboboxLabel>
              <ComboboxCollection>
                {(model: Model) => (
                  <ComboboxItem key={model.id} value={model}>
                    {model.name}
                  </ComboboxItem>
                )}
              </ComboboxCollection>
            </ComboboxGroup>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

/**
 * The models in their groups, in the sequence of the server: one group for
 * the built-in models, one for the tested gateway models, and one for each
 * company of the other gateway models.
 */
function groupsOf(models: Model[]): ModelGroup[] {
  const groups: ModelGroup[] = [];
  for (const model of models) {
    const heading = headingOf(model);
    const last = groups.at(-1);
    if (last?.value === heading) {
      last.items.push(model);
    } else {
      groups.push({ value: heading, items: [model] });
    }
  }
  return groups;
}

/** The heading of the group of a model. */
function headingOf(model: Model): string {
  switch (model.group) {
    case "built-in":
      return "Built-in";
    case "tested":
      return "Tested on the AI Gateway";
    case "gateway":
      return `AI Gateway: ${model.creator}`;
  }
}

/**
 * The models of the AI server, or `network-error` if the request did not
 * arrive. Throws if the server answers with an error status or with no
 * list of models: that is a fault of the server.
 */
async function loadModels(
  url: string,
): Promise<
  { error?: undefined; models: Model[] } | { error: "network-error" }
> {
  const answer = await fetchAnswer(url);
  if (answer.error !== undefined) {
    return answer;
  }
  const { response } = answer;
  if (!response.ok) {
    throw new Error(`The models did not load: status ${response.status}`);
  }
  const value: unknown = await response.json();
  if (!isModelList(value)) {
    throw new Error("The answer of the AI server is not a list of models");
  }
  return { models: value };
}

/** True for a list of models, as the AI server gives it. */
function isModelList(value: unknown): value is Model[] {
  return (
    Array.isArray(value) &&
    value.every(
      (model) =>
        typeof model === "object" &&
        model !== null &&
        typeof model.id === "string" &&
        typeof model.name === "string" &&
        typeof model.creator === "string" &&
        (model.group === "built-in" ||
          model.group === "tested" ||
          model.group === "gateway"),
    )
  );
}
