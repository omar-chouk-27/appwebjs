import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";
import { NextResponse } from "next/server";
import z from "zod";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  if (!id)
    return NextResponse.json({ error: "id is required" }, { status: 400 });

  const model = await prisma.model.findFirst({ where: { id } });

  if (!model)
    return NextResponse.json({ error: "Model not found" }, { status: 404 });

  return NextResponse.json(
    { id: model.id, name: model.name, provider: model.provider },
    { status: 200 },
  );
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const admin = await requireAdmin();

  if (!admin) {
    return NextResponse.json(
      { error: "Admin login required" },
      { status: 401 }
    );
  }

  const { id } = await params;

  try {
    const model = await prisma.model.findUnique({
      where: { id },
    });

    console.log("MODEL:", model);

    if (!model) {
      return NextResponse.json(
        { error: "Model does not exist in database" },
        { status: 404 }
      );
    }

    await prisma.model.delete({
      where: { id },
    });

    return NextResponse.json({
      message: "Model deleted successfully",
    });

  } catch (error) {
    console.error("DELETE ERROR:", error);

    return NextResponse.json(
      { error: "Database error", details: String(error) },
      { status: 500 }
    );
  }
}











export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const admin = await requireAdmin();

  if (!admin) {
    return NextResponse.json(
      { error: "Admin login required" },
      { status: 401 }
    );
  }

  const { id } = await params;

  try {
    const body = await req.json();
    const { price } = body;

    if (price === undefined || !Number.isInteger(price) || price < 0) {
      return NextResponse.json(
        { error: "A valid price is required" },
        { status: 400 }
      );
    }

    const updatedModel = await prisma.model.update({
      where: { id },
      data: { price },
    });

    return NextResponse.json({
      message: "Price updated successfully",
      model: updatedModel,
    });

  } catch (error) {
    console.error("UPDATE PRICE ERROR:", error);

    return NextResponse.json(
      { error: "Failed to update price" },
      { status: 500 }
    );
  }
}