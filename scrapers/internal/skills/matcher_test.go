package skills

import "testing"

func TestIsFresherJob(t *testing.T) {
	tests := []struct {
		name        string
		title       string
		description string
		want        bool
	}{
		{
			name:        "accepts explicit fresher role",
			title:       "Graduate Engineer Trainee",
			description: "Great fit for fresh graduates with strong fundamentals in Java and SQL.",
			want:        true,
		},
		{
			name:        "accepts role with 0 to 1 years experience",
			title:       "Software Engineer",
			description: "Looking for candidates with 0 to 1 years of experience in backend development.",
			want:        true,
		},
		{
			name:        "accepts software engineer role without senior indicators",
			title:       "Software Engineer",
			description: "Build product features with React and Node.js in a fast-moving team.",
			want:        true,
		},
		{
			name:        "rejects senior title even if software role",
			title:       "Senior Software Engineer",
			description: "Hands-on role building distributed systems.",
			want:        false,
		},
		{
			name:        "rejects higher experience requirement",
			title:       "Software Engineer",
			description: "Requires 3+ years of experience with AWS and microservices.",
			want:        false,
		},
		{
			name:        "rejects level ii role",
			title:       "Software Engineer II",
			description: "Own backend services and mentor teammates.",
			want:        false,
		},
		{
			name:        "rejects 2-4 yrs range in title",
			title:       "AI Native Software Engineer (Python, 2-4 yrs)",
			description: "Click to apply on LinkedIn to view full description.",
			want:        false,
		},
		{
			name:        "rejects 2 to 5 yrs range in description",
			title:       "Backend Developer",
			description: "Requires 2 to 5 yrs of experience in Go.",
			want:        false,
		},
		{
			name:        "rejects 2+ yrs shorthand",
			title:       "Frontend Developer (2+ yrs)",
			description: "React and TypeScript.",
			want:        false,
		},
		{
			name:        "accepts 0-2 years range",
			title:       "Software Developer (0-2 yrs)",
			description: "Freshers welcome.",
			want:        true,
		},
		{
			name:        "accepts 1-2 years range",
			title:       "Backend Engineer (1-2 years)",
			description: "Early career role.",
			want:        true,
		},
		{
			name:        "rejects 1-3 yrs range",
			title:       "Backend Developer (1-3 yrs)",
			description: "Click to apply on LinkedIn.",
			want:        false,
		},
		{
			name:        "rejects mid-level and sde2 titles",
			title:       "Mid-Level Software Engineer (SDE2)",
			description: "Build backend services.",
			want:        false,
		},
		{
			name:        "accepts sde-i backend title",
			title:       "SDE-I (Backend)",
			description: "Click to apply on LinkedIn.",
			want:        true,
		},
		{
			name:        "accepts software development engineer i title",
			title:       "Software Development Engineer I",
			description: "Click to apply on LinkedIn.",
			want:        true,
		},
		{
			name:        "accepts software dev engineer i university title",
			title:       "Software Dev Engineer I, Amazon University Talent Acquisition",
			description: "Click to apply on LinkedIn.",
			want:        true,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := IsFresherJob(tt.title, tt.description)
			if got != tt.want {
				t.Fatalf("IsFresherJob(%q, %q) = %v, want %v", tt.title, tt.description, got, tt.want)
			}
		})
	}
}

func TestIsSoftwareJobSDEVariants(t *testing.T) {
	titles := []string{
		"Golang Developer (SDE 1)",
		"SDE-I (Backend)",
		"Software Development Engineer I",
		"Software Dev Engineer I, Amazon University Talent Acquisition",
		"Software Development Engineering - Professional I",
		"Associate Engineer",
	}
	for _, title := range titles {
		if !IsSoftwareJob(title) {
			t.Fatalf("expected IsSoftwareJob(%q) = true, got false", title)
		}
	}
}
