import postgres from "postgres";

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Falta la variable de entorno ${name}.`);
  }
  return value;
}

export function jobsSql() {
  return postgres(required("DATABASE_URL_JOBS"), {
    prepare: false,
    max: 1,
  });
}
