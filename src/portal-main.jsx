import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { IotPortalApp } from "./IotPortal";
import "./styles.css";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <IotPortalApp />
  </React.StrictMode>,
);
