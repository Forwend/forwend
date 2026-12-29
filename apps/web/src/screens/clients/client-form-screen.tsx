"use client";

import { useGetClientQuery } from "@/features/clients/api/clients-api";
import { ClientForm } from "@/features/clients/components/client-form";
import { CLIENTS_COPY as COPY } from "@/features/clients/constants/clients-copy";
import { RecordMissing } from "@/features/profiles/components/record-missing";
import { useAppSession } from "@/features/profiles/hooks/use-app-session";
import { notFound } from "@/shared/api/api-error";
import { LoadError } from "@/shared/components/load-error";
import { PageTitle } from "@/shared/components/page-title";
import { EditorSkeleton } from "@/shared/components/step-form";
import { APP_ROUTES } from "@/shared/config/routes";

export interface ClientFormScreenProps {
  clientId?: string; // none: a new client
}

export function ClientFormScreen({ clientId }: ClientFormScreenProps) {
  const { profile } = useAppSession();
  const read = useGetClientQuery(
    { profileId: profile.profileId, clientId: clientId ?? "" },
    { skip: !clientId },
  );
  const client = read.currentData;
  if (clientId && notFound(read.error)) return <RecordMissing kind="clients" recordId={clientId} />;
  return (
    <div className="flex max-w-6xl flex-col gap-6">
      <PageTitle className="min-w-0 break-words">
        {clientId ? (client?.name ?? COPY.editTitle) : COPY.newTitle}
      </PageTitle>
      {!clientId ? (
        <ClientForm key={profile.profileId} profileId={profile.profileId} />
      ) : client ? (
        // A new form per client, so it never keeps another client's values.
        <ClientForm key={client.clientId} profileId={profile.profileId} client={client} />
      ) : read.isError ? (
        <LoadError
          message={COPY.failed}
          onRetry={() => void read.refetch()}
          retrying={read.isFetching}
        />
      ) : (
        <EditorSkeleton
          title={COPY.editTitle}
          cancelHref={`${APP_ROUTES.clients}/${clientId}`}
          cancel={COPY.cancel}
          editing
        />
      )}
    </div>
  );
}
