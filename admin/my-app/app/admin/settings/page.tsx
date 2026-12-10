"use client";

import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";
import { parseApiError } from "@/lib/api/error";
import { userService } from "@/lib/api/services/user.service";

const profileSchema = z.object({
  email: z.string().email().optional().or(z.literal("")),
  full_name: z.string().optional(),
  phone: z.string().optional(),
  designation: z.string().optional(),
});

const passwordSchema = z.object({
  currentPassword: z.string().min(6),
  newPassword: z.string().min(6),
});

type ProfileValues = z.infer<typeof profileSchema>;
type PasswordValues = z.infer<typeof passwordSchema>;

export default function SettingsPage() {
  const { user, refreshSession } = useAuth();

  const profileForm = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      email: String(user?.email ?? ""),
      full_name: String(user?.full_name ?? ""),
      phone: String(user?.phone ?? ""),
      designation: String((user?.designation as string | undefined) ?? ""),
    },
  });

  const passwordForm = useForm<PasswordValues>({
    resolver: zodResolver(passwordSchema),
    defaultValues: {
      currentPassword: "",
      newPassword: "",
    },
  });

  const submitProfile = profileForm.handleSubmit(async (values) => {
    try {
      await userService.updateProfile(values);
      await refreshSession();
      toast.success("Profile updated");
    } catch (error) {
      toast.error(parseApiError(error));
    }
  });

  const submitPassword = passwordForm.handleSubmit(async (values) => {
    try {
      await userService.updatePassword(values as unknown as Record<string, unknown>);
      toast.success("Password updated");
      passwordForm.reset();
    } catch (error) {
      toast.error(parseApiError(error));
    }
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Settings</h1>
        <p className="text-sm text-muted-foreground">Profile and credential controls via user endpoints.</p>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Update profile</CardTitle>
          </CardHeader>
          <CardContent>
            <form className="space-y-3" onSubmit={submitProfile}>
              <div className="space-y-1">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" {...profileForm.register("email")} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="full_name">Full name</Label>
                <Input id="full_name" {...profileForm.register("full_name")} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="phone">Phone</Label>
                <Input id="phone" {...profileForm.register("phone")} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="designation">Designation</Label>
                <Input id="designation" {...profileForm.register("designation")} />
              </div>

              <Button type="submit">Save profile</Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Update password</CardTitle>
          </CardHeader>
          <CardContent>
            <form className="space-y-3" onSubmit={submitPassword}>
              <div className="space-y-1">
                <Label htmlFor="currentPassword">Current password</Label>
                <Input id="currentPassword" type="password" {...passwordForm.register("currentPassword")} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="newPassword">New password</Label>
                <Input id="newPassword" type="password" {...passwordForm.register("newPassword")} />
              </div>
              <Button type="submit">Update password</Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
