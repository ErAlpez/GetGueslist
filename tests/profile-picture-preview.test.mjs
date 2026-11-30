import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function loadProfilePictureForm(hookValues) {
  const source = require("node:fs").readFileSync(
    path.join(root, "src/components/profile-picture-form.tsx"),
    "utf8",
  );
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const loaded = { exports: {} };
  const values = [...hookValues];
  const icon = (props) => React.createElement("svg", props);
  const mocks = {
    react: {
      ...React,
      useEffect: () => {},
      useRef: (current) => ({ current }),
      useState: (initial) => [values.length ? values.shift() : initial, () => {}],
    },
    "next/image": {
      __esModule: true,
      default: ({ alt, className, height, src, width }) =>
        React.createElement("img", { alt, className, height, src, width }),
    },
    "next/navigation": { useRouter: () => ({ refresh: () => {} }) },
    "lucide-react": { LoaderCircle: icon, Save: icon, Trash2: icon, Upload: icon },
    "@/components/preferences-provider": { usePreferences: () => ({ t: (value) => value }) },
    "@/components/confirm-button": {
      ConfirmButton: ({ children, ...props }) => React.createElement("button", props, children),
    },
    "@/components/settings-mutation-request": { submitSettingsMutation: async () => ({}) },
  };
  const localRequire = (name) => Object.hasOwn(mocks, name) ? mocks[name] : require(name);
  new Function("require", "module", "exports", output)(localRequire, loaded, loaded.exports);
  return loaded.exports.ProfilePictureForm;
}

test("keeps the submitted photo visible until refreshed profile data arrives", () => {
  const submittedImage = "data:image/jpeg;base64,uploaded";
  const ProfilePictureForm = loadProfilePictureForm([
    { success: "Profile photo updated." },
    false,
    submittedImage,
    "",
    null,
    submittedImage,
  ]);
  const html = renderToStaticMarkup(
    React.createElement(ProfilePictureForm, { image: null, name: "Alex" }),
  );

  assert.ok(html.includes(`src="${submittedImage}"`));
});

test("shows refreshed profile data after the saved photo reaches the server props", () => {
  const submittedImage = "data:image/jpeg;base64,uploaded";
  const refreshedImage = "data:image/avif;base64,saved";
  const ProfilePictureForm = loadProfilePictureForm([
    { success: "Profile photo updated." },
    false,
    submittedImage,
    "",
    null,
    submittedImage,
  ]);
  const html = renderToStaticMarkup(
    React.createElement(ProfilePictureForm, { image: refreshedImage, name: "Alex" }),
  );

  assert.ok(html.includes(`src="${refreshedImage}"`));
  assert.ok(!html.includes(`src="${submittedImage}"`));
});
