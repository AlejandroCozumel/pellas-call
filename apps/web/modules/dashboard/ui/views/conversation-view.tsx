import React from "react";

export const ConversationView = () => {
  return (
    <div className="flex h-full flex-1 flex-col gap-y-4 bg-muted">
      <div className="flex flex-1 items-center justify-center gap-x-2">
        <img
          alt="Grupo Pellas logo"
          src="/logo.svg"
          className="size-10 object-contain"
        />
        <p className="font-semibold text-lg">Grupo Pellas</p>
      </div>
    </div>
  );
};
