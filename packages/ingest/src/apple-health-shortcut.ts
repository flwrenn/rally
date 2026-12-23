// Builds the "rally bridge" shortcut as a property list, so the automation on
// the phone is generated from the same list of Health types the parser knows.
//
// The action format is not documented by Apple. It was read on 2026-12-05 from
// a shortcut built by hand in the Shortcuts app on an iOS 26.1 simulator, and
// the output of this file ran there against the bridge endpoint. Type names
// are the stored ones, which differ from the labels the app shows: the app's
// "Dietary Energy" is stored as "Dietary Calories".

type Plist = string | number | boolean | Plist[] | { [key: string]: Plist };

export type BridgeShortcutType = {
  // The stored name of the Health sample type.
  type: string;
  // How many of the latest samples one run sends.
  limit: number;
};

export type BridgeShortcutOptions = {
  types: BridgeShortcutType[];
  // Placeholders by default, so a generated file carries no secret. The person
  // importing the shortcut replaces both texts on the phone.
  url?: string;
  token?: string;
};

// The types that have data in the Health app on the user's iPhone, as the user
// read them there on 2026-12-05, plus Heart Rate, which the Health app showed
// with data on 2026-12-07. A type with no sample ends the run, so no other
// type is listed.
//
// The limits are small to keep a run short. With 1000 samples for each of four
// types a run took one to four minutes, and a run cut short by a locked phone
// stopped there. The lower limits did not prevent that (docs/APPLE-HEALTH-BRIDGE.md).
// A limit sets how far back a read reaches: a gap between successful reads of a
// type longer than that loses the span. Heart Rate comes last with 1000 samples,
// so a read that fails there costs only Heart Rate and the end marker.
//
// Stored names where they differ from the Health app's labels: "Dietary
// Calories" is Dietary Energy, "Sugar" is Dietary Sugar, "Active Calories" is
// Active Energy, and "Resting Calories" is Resting Energy.
const trialTypes = [
  { type: "Dietary Calories", first: 200, second: 50 },
  { type: "Carbohydrates", first: 200, second: 50 },
  { type: "Protein", first: 200, second: 50 },
  { type: "Total Fat", first: 200, second: 50 },
  { type: "Saturated Fat", first: 200, second: 50 },
  { type: "Fiber", first: 200, second: 50 },
  { type: "Sugar", first: 200, second: 50 },
  { type: "Sodium", first: 200, second: 50 },
  { type: "Flights Climbed", first: 200, second: 50 },
  { type: "Walking + Running Distance", first: 1000, second: 150 },
  { type: "Active Calories", first: 1000, second: 150 },
  { type: "Resting Calories", first: 1000, second: 150 },
  { type: "Steps", first: 1000, second: 150 },
  { type: "Heart Rate", first: undefined, second: 1000 },
];

// Keep both trial lists stable when the next shortcut changes. Guessing a
// larger limit for a stored read would turn a partial read into a full one.
const firstTrial = trialTypes.filter((entry) => entry.first !== undefined);

export function trialLimit(types: readonly string[], type: string): number | undefined {
  const first = types.length === firstTrial.length;
  const list = first ? firstTrial : trialTypes;
  if (list.length !== types.length || !list.every((entry, i) => entry.type === types[i])) {
    return undefined;
  }
  const entry = list.find((entry) => entry.type === type);
  return first ? entry?.first : entry?.second;
}

export const bridgeTypes = trialTypes.map(({ type, second }) => ({ type, limit: second }));

// One read of the nutrition of the past ten years, for a record that starts
// with past data. A read that returns fewer samples than its limit replaces the
// whole window, so the limit has to exceed what the window holds: ten years at
// five entries a day is 18250. Nutrition is the first eight types.
export const historyTypes = trialTypes.slice(0, 8).map(({ type }) => ({ type, limit: 20_000 }));

// "Find Health Samples" has no filter for "any date", and it stops the whole
// shortcut with "No Samples Found" when its result is empty. A ten-year window
// with a limit keeps a type that has any history from ending the run.
const windowDays = 3650;

// Shortcuts marks the place of a variable inside a text with U+FFFC.
const variableMark = "￼";

type Token = { [key: string]: Plist };

function text(...parts: (string | Token)[]): Plist {
  let string = "";
  const attachmentsByRange: { [range: string]: Plist } = {};
  for (const part of parts) {
    if (typeof part === "string") {
      string += part;
    } else {
      attachmentsByRange[`{${string.length}, 1}`] = part;
      string += variableMark;
    }
  }
  return { Value: { string, attachmentsByRange }, WFSerializationType: "WFTextTokenString" };
}

function variable(name: string): Token {
  return { Type: "Variable", VariableName: name };
}

function output(uuid: string, name: string, ...aggrandizements: Plist[]): Token {
  return aggrandizements.length > 0
    ? { Type: "ActionOutput", OutputUUID: uuid, OutputName: name, Aggrandizements: aggrandizements }
    : { Type: "ActionOutput", OutputUUID: uuid, OutputName: name };
}

function property(name: string): Plist {
  return { Type: "WFPropertyVariableAggrandizement", PropertyName: name };
}

const iso8601: Plist = {
  Type: "WFDateFormatVariableAggrandizement",
  WFDateFormatStyle: "ISO 8601",
  WFISO8601IncludeTime: true,
};

function attachment(token: Token): Plist {
  return { Value: token, WFSerializationType: "WFTextTokenAttachment" };
}

function dictionary(rows: [key: string, value: Plist][]): Plist {
  return {
    Value: {
      WFDictionaryFieldValueItems: rows.map(([key, value]) => ({
        WFItemType: 0,
        WFKey: text(key),
        WFValue: value,
      })),
    },
    WFSerializationType: "WFDictionaryFieldValue",
  };
}

function action(identifier: string, parameters: { [key: string]: Plist }): Plist {
  return {
    WFWorkflowActionIdentifier: `is.workflow.actions.${identifier}`,
    WFWorkflowActionParameters: parameters,
  };
}

function setVariable(name: string, from: Token): Plist {
  return action("setvariable", { WFVariableName: name, WFInput: attachment(from) });
}

function findLatestSamples(uuid: string, { type, limit }: BridgeShortcutType): Plist {
  return action("filter.health.quantity", {
    UUID: uuid,
    WFContentItemFilter: {
      Value: {
        WFActionParameterFilterPrefix: 1,
        WFActionParameterFilterTemplates: [
          {
            Bounded: true,
            Operator: 4,
            Property: "Type",
            Removable: false,
            Values: {
              Enumeration: { Value: type, WFSerializationType: "WFStringSubstitutableState" },
            },
          },
          {
            Bounded: true,
            Operator: 1001,
            Property: "Start Date",
            Removable: false,
            // Unit 16 is days.
            Values: { Number: String(windowDays), Unit: 16 },
          },
        ],
        WFContentPredicateBoundedDate: false,
      },
      WFSerializationType: "WFContentPredicateTableTemplate",
    },
    WFContentItemSortProperty: "Start Date",
    WFContentItemSortOrder: "Latest First",
    WFContentItemLimitEnabled: true,
    WFContentItemLimitNumber: limit,
  });
}

function post(uuid: string, fields: [key: string, value: Plist][]): Plist {
  return action("downloadurl", {
    UUID: uuid,
    WFURL: text(variable("url")),
    WFHTTPMethod: "POST",
    ShowHeaders: true,
    WFHTTPHeaders: dictionary([["Authorization", text("Bearer ", variable("token"))]]),
    WFHTTPBodyType: "JSON",
    WFJSONValues: dictionary([["run", text(variable("run"))], ...fields]),
  });
}

export function bridgeShortcutActions({
  types,
  url = "PASTE THE BRIDGE URL HERE",
  token = "PASTE THE BRIDGE TOKEN HERE",
}: BridgeShortcutOptions): Plist[] {
  // Counted identifiers keep the output the same from one build to the next.
  let count = 0;
  const uuid = () => `00000000-0000-4000-8000-${String(++count).padStart(12, "0")}`;

  const urlText = uuid();
  const tokenText = uuid();
  const now = uuid();
  const formatted = uuid();
  const actions: Plist[] = [
    action("gettext", { UUID: urlText, WFTextActionText: text(url) }),
    setVariable("url", output(urlText, "Text")),
    action("gettext", { UUID: tokenText, WFTextActionText: text(token) }),
    setVariable("token", output(tokenText, "Text")),
    action("date", { UUID: now }),
    action("format.date", {
      UUID: formatted,
      WFDateFormatStyle: "ISO 8601",
      WFISO8601IncludeTime: true,
      WFDate: text(output(now, "Date")),
    }),
    setVariable("run", output(formatted, "Formatted Date")),
    // Posted before Health is read. A start with nothing after it means the
    // network worked and the first Health read did not.
    post(uuid(), [
      ["stage", text("start")],
      ["types", text(types.map(({ type }) => type).join("\n"))],
    ]),
  ];

  // One post per type, in order. A read that finds nothing ends the run, so
  // the server learns which type that was: the one after the last it received.
  for (const entry of types) {
    const readAt = uuid();
    const find = uuid();
    // A list of samples becomes one text with a line per sample. This avoids a
    // "Repeat" loop, which is the slow part with thousands of samples.
    const column = (...aggrandizements: Plist[]) =>
      text(output(find, "Health Samples", ...aggrandizements));
    actions.push(
      action("date", { UUID: readAt }),
      findLatestSamples(find, entry),
      post(uuid(), [
        ["stage", text("data")],
        ["type", text(entry.type)],
        ["readAt", text(output(readAt, "Date", iso8601))],
        ["limit", text(String(entry.limit))],
        ["value", column(property("Value"))],
        ["unit", column(property("Unit"))],
        ["start", column(property("Start Date"), iso8601)],
        ["end", column(property("End Date"), iso8601)],
        ["duration", column(property("Duration"))],
        ["source", column(property("Source"))],
        ["name", column(property("Name"))],
      ]),
    );
  }

  actions.push(post(uuid(), [["stage", text("end")]]));
  return actions;
}

function escapeXml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function toXml(value: Plist, indent: string): string {
  if (typeof value === "string") return `${indent}<string>${escapeXml(value)}</string>\n`;
  if (typeof value === "number") return `${indent}<integer>${value}</integer>\n`;
  if (typeof value === "boolean") return `${indent}<${value}/>\n`;
  if (Array.isArray(value)) {
    const items = value.map((item) => toXml(item, `${indent}\t`)).join("");
    return `${indent}<array>\n${items}${indent}</array>\n`;
  }
  const entries = Object.entries(value)
    .map(([key, item]) => `${indent}\t<key>${escapeXml(key)}</key>\n${toXml(item, `${indent}\t`)}`)
    .join("");
  return `${indent}<dict>\n${entries}${indent}</dict>\n`;
}

// The file the Shortcuts app imports, once `shortcuts sign` has signed it.
export function bridgeShortcutFile(options: BridgeShortcutOptions): string {
  const file: Plist = {
    WFWorkflowActions: bridgeShortcutActions(options),
    WFWorkflowClientVersion: "4042.0.4",
    WFWorkflowMinimumClientVersion: 900,
    WFWorkflowMinimumClientVersionString: "900",
    WFWorkflowHasShortcutInputVariables: false,
    WFWorkflowIcon: { WFWorkflowIconStartColor: 4282601983, WFWorkflowIconGlyphNumber: 59511 },
    WFWorkflowImportQuestions: [],
    WFWorkflowInputContentItemClasses: [],
    WFWorkflowOutputContentItemClasses: [],
    WFWorkflowTypes: [],
  };
  return [
    '<?xml version="1.0" encoding="UTF-8"?>\n',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n',
    '<plist version="1.0">\n',
    toXml(file, ""),
    "</plist>\n",
  ].join("");
}
