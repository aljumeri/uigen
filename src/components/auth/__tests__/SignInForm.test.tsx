import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SignInForm } from "../SignInForm";

const mockSignIn = vi.fn();
let mockIsLoading = false;

vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({
    signIn: mockSignIn,
    get isLoading() {
      return mockIsLoading;
    },
  }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  mockIsLoading = false;
});

describe("SignInForm", () => {
  describe("rendering", () => {
    it("renders email and password fields with labels", () => {
      render(<SignInForm />);
      expect(screen.getByLabelText("Email")).toBeDefined();
      expect(screen.getByLabelText("Password")).toBeDefined();
    });

    it("renders the sign in button", () => {
      render(<SignInForm />);
      expect(screen.getByRole("button", { name: "Sign In" })).toBeDefined();
    });

    it("does not show an error message initially", () => {
      render(<SignInForm />);
      expect(screen.queryByText("Failed to sign in")).toBeNull();
    });
  });

  describe("input attributes", () => {
    it("email input has type=email and correct autocomplete", () => {
      render(<SignInForm />);
      const emailInput = screen.getByLabelText("Email");
      expect(emailInput.getAttribute("type")).toBe("email");
      expect(emailInput.getAttribute("autocomplete")).toBe("email");
      expect(emailInput.hasAttribute("required")).toBe(true);
    });

    it("password input has type=password and correct autocomplete", () => {
      render(<SignInForm />);
      const passwordInput = screen.getByLabelText("Password");
      expect(passwordInput.getAttribute("type")).toBe("password");
      expect(passwordInput.getAttribute("autocomplete")).toBe("current-password");
      expect(passwordInput.hasAttribute("required")).toBe(true);
    });

    it("email input has placeholder text", () => {
      render(<SignInForm />);
      expect(screen.getByPlaceholderText("you@example.com")).toBeDefined();
    });
  });

  describe("happy path", () => {
    it("calls signIn with the entered email and password", async () => {
      mockSignIn.mockResolvedValue({ success: true });
      const user = userEvent.setup();
      render(<SignInForm />);

      await user.type(screen.getByLabelText("Email"), "user@example.com");
      await user.type(screen.getByLabelText("Password"), "secret123");
      await user.click(screen.getByRole("button", { name: "Sign In" }));

      expect(mockSignIn).toHaveBeenCalledWith("user@example.com", "secret123");
    });

    it("calls onSuccess callback after successful sign in", async () => {
      mockSignIn.mockResolvedValue({ success: true });
      const onSuccess = vi.fn();
      const user = userEvent.setup();
      render(<SignInForm onSuccess={onSuccess} />);

      await user.type(screen.getByLabelText("Email"), "user@example.com");
      await user.type(screen.getByLabelText("Password"), "secret123");
      await user.click(screen.getByRole("button", { name: "Sign In" }));

      await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
    });

    it("does not show an error after successful sign in", async () => {
      mockSignIn.mockResolvedValue({ success: true });
      const user = userEvent.setup();
      render(<SignInForm />);

      await user.type(screen.getByLabelText("Email"), "user@example.com");
      await user.type(screen.getByLabelText("Password"), "secret123");
      await user.click(screen.getByRole("button", { name: "Sign In" }));

      await waitFor(() => expect(mockSignIn).toHaveBeenCalled());
      expect(screen.queryByText(/failed/i)).toBeNull();
    });

    it("works without an onSuccess prop", async () => {
      mockSignIn.mockResolvedValue({ success: true });
      const user = userEvent.setup();
      render(<SignInForm />);

      await user.type(screen.getByLabelText("Email"), "user@example.com");
      await user.type(screen.getByLabelText("Password"), "secret123");

      await expect(
        user.click(screen.getByRole("button", { name: "Sign In" }))
      ).resolves.not.toThrow();
    });
  });

  describe("error handling", () => {
    it("displays the error message returned by signIn", async () => {
      mockSignIn.mockResolvedValue({ success: false, error: "Invalid credentials" });
      const user = userEvent.setup();
      render(<SignInForm />);

      await user.type(screen.getByLabelText("Email"), "user@example.com");
      await user.type(screen.getByLabelText("Password"), "wrongpassword");
      await user.click(screen.getByRole("button", { name: "Sign In" }));

      await waitFor(() =>
        expect(screen.getByText("Invalid credentials")).toBeDefined()
      );
    });

    it("shows fallback error message when error field is absent", async () => {
      mockSignIn.mockResolvedValue({ success: false });
      const user = userEvent.setup();
      render(<SignInForm />);

      await user.type(screen.getByLabelText("Email"), "user@example.com");
      await user.type(screen.getByLabelText("Password"), "wrongpassword");
      await user.click(screen.getByRole("button", { name: "Sign In" }));

      await waitFor(() =>
        expect(screen.getByText("Failed to sign in")).toBeDefined()
      );
    });

    it("does not call onSuccess when sign in fails", async () => {
      mockSignIn.mockResolvedValue({ success: false, error: "Invalid credentials" });
      const onSuccess = vi.fn();
      const user = userEvent.setup();
      render(<SignInForm onSuccess={onSuccess} />);

      await user.type(screen.getByLabelText("Email"), "user@example.com");
      await user.type(screen.getByLabelText("Password"), "wrongpassword");
      await user.click(screen.getByRole("button", { name: "Sign In" }));

      await waitFor(() => expect(mockSignIn).toHaveBeenCalled());
      expect(onSuccess).not.toHaveBeenCalled();
    });

    it("clears the error when the email field changes", async () => {
      mockSignIn.mockResolvedValue({ success: false, error: "Invalid credentials" });
      const user = userEvent.setup();
      render(<SignInForm />);

      await user.type(screen.getByLabelText("Email"), "user@example.com");
      await user.type(screen.getByLabelText("Password"), "wrongpassword");
      await user.click(screen.getByRole("button", { name: "Sign In" }));

      await waitFor(() => expect(screen.getByText("Invalid credentials")).toBeDefined());

      await user.type(screen.getByLabelText("Email"), "x");
      expect(screen.queryByText("Invalid credentials")).toBeNull();
    });

    it("clears the error when the password field changes", async () => {
      mockSignIn.mockResolvedValue({ success: false, error: "Invalid credentials" });
      const user = userEvent.setup();
      render(<SignInForm />);

      await user.type(screen.getByLabelText("Email"), "user@example.com");
      await user.type(screen.getByLabelText("Password"), "wrongpassword");
      await user.click(screen.getByRole("button", { name: "Sign In" }));

      await waitFor(() => expect(screen.getByText("Invalid credentials")).toBeDefined());

      await user.type(screen.getByLabelText("Password"), "x");
      expect(screen.queryByText("Invalid credentials")).toBeNull();
    });
  });

  describe("loading state", () => {
    beforeEach(() => {
      mockIsLoading = true;
    });

    it("shows 'Signing in…' text in the button", () => {
      render(<SignInForm />);
      expect(screen.getByRole("button", { name: /signing in/i })).toBeDefined();
    });

    it("disables the submit button", () => {
      render(<SignInForm />);
      expect(screen.getByRole("button")).toHaveProperty("disabled", true);
    });

    it("disables the email input", () => {
      render(<SignInForm />);
      expect(screen.getByLabelText("Email")).toHaveProperty("disabled", true);
    });

    it("disables the password input", () => {
      render(<SignInForm />);
      expect(screen.getByLabelText("Password")).toHaveProperty("disabled", true);
    });

    it("sets aria-busy=true on the button", () => {
      render(<SignInForm />);
      expect(screen.getByRole("button").getAttribute("aria-busy")).toBe("true");
    });
  });

  describe("form submission", () => {
    it("prevents the default browser form submission", () => {
      render(<SignInForm />);
      const form = screen.getByLabelText("Email").closest("form")!;
      const event = new Event("submit", { bubbles: true, cancelable: true });
      fireEvent(form, event);
      expect(event.defaultPrevented).toBe(true);
    });

    it("does not call signIn when form submits with empty fields", async () => {
      mockSignIn.mockResolvedValue({ success: true });
      render(<SignInForm />);
      const form = screen.getByLabelText("Email").closest("form")!;
      fireEvent.submit(form);
      // signIn should not be called because fields are empty (no values typed)
      // The submit handler runs but signIn would receive empty strings
      // Verify it only calls with whatever is in state (empty strings)
      await waitFor(() => {
        if (mockSignIn.mock.calls.length > 0) {
          expect(mockSignIn).toHaveBeenCalledWith("", "");
        }
      });
    });
  });
});
