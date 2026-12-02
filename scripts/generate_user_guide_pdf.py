#!/usr/bin/env python3
"""
Generate a professional, publication-quality User Guide PDF for Zookd Messenger
using ReportLab.
"""

import sys
import os
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.units import inch
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import (
    SimpleDocTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
    HRFlowable,
    KeepTogether,
)
from reportlab.pdfgen import canvas

class NumberedCanvas(canvas.Canvas):
    """
    Two-pass canvas to dynamically compute and print 'Page X of Y' in the footer.
    """
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._saved_page_states = []

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self.draw_header_footer(num_pages)
            super().showPage()
        super().save()

    def draw_header_footer(self, page_count):
        self.saveState()
        self.setFont("Helvetica", 8)
        self.setFillColor(colors.HexColor("#8696a0"))

        # Header (pages > 1)
        if self._pageNumber > 1:
            self.drawString(54, 750, "Zookd Messenger — Complete User Manual")
            self.drawRightString(558, 750, "Official Documentation")
            self.setStrokeColor(colors.HexColor("#e2e8f0"))
            self.setLineWidth(0.5)
            self.line(54, 744, 558, 744)

        # Footer (all pages)
        self.setStrokeColor(colors.HexColor("#e2e8f0"))
        self.setLineWidth(0.5)
        self.line(54, 45, 558, 45)

        self.drawString(54, 32, "Confidential & Proprietary — Zookd Messenger © 2026")
        page_text = f"Page {self._pageNumber} of {page_count}"
        self.drawRightString(558, 32, page_text)
        self.restoreState()


def build_pdf(filename="docs/USER_GUIDE.pdf"):
    doc = SimpleDocTemplate(
        filename,
        pagesize=letter,
        leftMargin=54,
        rightMargin=54,
        topMargin=54,
        bottomMargin=54,
    )

    styles = getSampleStyleSheet()

    # Custom styles
    title_style = ParagraphStyle(
        'DocTitle',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=24,
        leading=28,
        textColor=colors.HexColor('#111b21'),
        alignment=0,
    )

    subtitle_style = ParagraphStyle(
        'DocSubtitle',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=12,
        leading=16,
        textColor=colors.HexColor('#00a884'),
        alignment=0,
    )

    h1_style = ParagraphStyle(
        'SectionHeading',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=14,
        leading=18,
        textColor=colors.HexColor('#111b21'),
        spaceBefore=14,
        spaceAfter=6,
    )

    h2_style = ParagraphStyle(
        'SubSectionHeading',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=11,
        leading=15,
        textColor=colors.HexColor('#00a884'),
        spaceBefore=10,
        spaceAfter=4,
    )

    body_style = ParagraphStyle(
        'BodyDark',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=9.5,
        leading=14,
        textColor=colors.HexColor('#202c33'),
        spaceAfter=6,
    )

    bullet_style = ParagraphStyle(
        'BulletItem',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=9,
        leading=13.5,
        textColor=colors.HexColor('#202c33'),
        leftIndent=15,
        spaceAfter=3,
    )

    callout_style = ParagraphStyle(
        'CalloutText',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=9,
        leading=13,
        textColor=colors.HexColor('#111b21'),
    )

    story = []

    # Title & Header Banner
    story.append(Paragraph("ZOOKD MESSENGER", subtitle_style))
    story.append(Spacer(1, 4))
    story.append(Paragraph("Complete User Guide & System Manual", title_style))
    story.append(Spacer(1, 4))
    story.append(Paragraph("The definitive guide to messaging, voice calling, friends, and account security", body_style))
    story.append(Spacer(1, 8))
    story.append(HRFlowable(width="100%", thickness=2, color=colors.HexColor('#00a884'), spaceBefore=4, spaceAfter=14))

    # Section 1: Welcome & Overview
    story.append(Paragraph("1. Welcome to Zookd Messenger", h1_style))
    story.append(Paragraph(
        "<b>Zookd Messenger</b> is a secure, cross-platform communication app designed with authentic WhatsApp styling. "
        "It provides real-time messaging with live delivery checkmarks, high-definition WebRTC voice calling, mutual friendship authorization, "
        "and password-backed authentication powered by Google Firebase Phone Auth.",
        body_style
    ))

    # Feature Matrix Table
    data = [
        [Paragraph("<b>Capability</b>", callout_style), Paragraph("<b>Specification</b>", callout_style), Paragraph("<b>Key Benefit</b>", callout_style)],
        [Paragraph("<b>Account Authentication</b>", body_style), Paragraph("Phone OTP + Password (Argon2id)", body_style), Paragraph("Fast returning login; no SMS delays", body_style)],
        [Paragraph("<b>Friendship Engine</b>", body_style), Paragraph("Strict 100-Friend Maximum Limit", body_style), Paragraph("Zero spam; genuine mutual connections only", body_style)],
        [Paragraph("<b>Real-Time Messaging</b>", body_style), Paragraph("Socket.IO + 3 Checkmark Statuses", body_style), Paragraph("Sent, Delivered, and Read confirmation", body_style)],
        [Paragraph("<b>Audio Calling</b>", body_style), Paragraph("WebRTC + Opus codec (STUN/TURN)", body_style), Paragraph("Crystal-clear peer-to-peer voice calls", body_style)],
        [Paragraph("<b>Message Safeguards</b>", body_style), Paragraph("15-min Edit, 24-hr Delete Everyone", body_style), Paragraph("Complete control over your sent messages", body_style)],
        [Paragraph("<b>Account Deletion</b>", body_style), Paragraph("Master Hard Deletion (Zero-PII)", body_style), Paragraph("Permanent data erasure on demand", body_style)],
    ]
    t = Table(data, colWidths=[1.8*inch, 2.3*inch, 2.7*inch])
    t.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#f1f5f9')),
        ('TEXTCOLOR', (0,0), (-1,0), colors.HexColor('#111b21')),
        ('ALIGN', (0,0), (-1,-1), 'LEFT'),
        ('VALIGN', (0,0), (-1,-1), 'TOP'),
        ('BOTTOMPADDING', (0,0), (-1,-1), 5),
        ('TOPPADDING', (0,0), (-1,-1), 5),
        ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor('#cbd5e1')),
    ]))
    story.append(t)
    story.append(Spacer(1, 14))

    # Section 2: Account Creation & Login
    story.append(Paragraph("2. Getting Started: Account Creation & Sign-In", h1_style))
    story.append(Paragraph("<b>2.1 New User Registration Flow:</b>", h2_style))
    story.append(Paragraph("• <b>Select Country</b>: Choose your country from the dropdown containing 200+ regions and international dial codes.", bullet_style))
    story.append(Paragraph("• <b>Enter Phone Number</b>: Provide your mobile number and click <i>Send Verification Code</i>.", bullet_style))
    story.append(Paragraph("• <b>Verify Code</b>: Enter the 6-digit OTP code received via SMS.", bullet_style))
    story.append(Paragraph("• <b>Set Your Password</b>: Choose a secure password (minimum 6 characters) and your Display Name.", bullet_style))
    story.append(Paragraph("• <b>Instant Activation</b>: Your account is initialized and you are automatically routed to your chat dashboard.", bullet_style))

    story.append(Paragraph("<b>2.2 Sign-In (Returning Users):</b>", h2_style))
    story.append(Paragraph(
        "To ensure lightning-fast access and zero telecom SMS delays, returning users simply enter their "
        "<b>Phone Number + Password</b> on the main screen to sign in instantly.",
        body_style
    ))

    story.append(Paragraph("<b>2.3 Self-Service Password Reset:</b>", h2_style))
    story.append(Paragraph(
        "If you forget your password, click <b>Forgot password?</b> on the login screen. "
        "Enter your registered phone number, input the OTP code sent to your phone, and enter your new password. "
        "Your account credentials will update immediately and log you in.",
        body_style
    ))
    story.append(Spacer(1, 10))

    # Section 3: 100-Friend Network Rule
    story.append(Paragraph("3. The 100-Friend Network Rule (Privacy First)", h1_style))
    story.append(Paragraph(
        "Unlike commercial social networks that promote endless subscriber lists, Zookd Messenger enforces a "
        "<b>hard cap of 100 mutual friends</b> per user based on Dunbar's social relationship model.",
        body_style
    ))
    story.append(Paragraph("• <b>Anti-Spam Guarantee</b>: Non-friends cannot send you unsolicited messages or start voice calls with you.", bullet_style))
    story.append(Paragraph("• <b>Mutual Consent</b>: Both parties must explicitly send and accept a friend request before conversations can begin.", bullet_style))
    story.append(Paragraph("• <b>Atomic Capacity Enforcement</b>: If either you or the recipient has reached 100 friends, new requests are blocked until a contact is removed.", bullet_style))
    story.append(Spacer(1, 10))

    # Section 4: Messaging & Checkmarks
    story.append(Paragraph("4. Real-Time Messaging & Status Indicators", h1_style))
    story.append(Paragraph("Zookd Messenger provides WhatsApp-style status checkmarks for complete message transparency:", body_style))
    story.append(Paragraph("• <b>Single Grey Tick (✓)</b>: Message transmitted from your device to the server.", bullet_style))
    story.append(Paragraph("• <b>Double Grey Ticks (✓✓)</b>: Message successfully delivered to your friend's device.", bullet_style))
    story.append(Paragraph("• <b>Double Blue Ticks (✓✓)</b>: Message opened and read by your friend.", bullet_style))
    story.append(Spacer(1, 4))

    story.append(Paragraph("<b>Message Controls & Safety:</b>", h2_style))
    story.append(Paragraph("• <b>Edit Messages</b>: Made a typo? Click or tap any sent message within <b>15 minutes</b> to edit the content.", bullet_style))
    story.append(Paragraph("• <b>Delete for Me</b>: Removes the selected message from your local screen only.", bullet_style))
    story.append(Paragraph("• <b>Delete for Everyone</b>: Erases the message for all conversation members within a <b>24-hour window</b>.", bullet_style))
    story.append(Spacer(1, 10))

    # Section 5: Voice Calling
    story.append(Paragraph("5. WebRTC Voice Calling", h1_style))
    story.append(Paragraph(
        "Make crystal-clear audio calls directly from your browser or mobile phone without telephone minute charges:",
        body_style
    ))
    story.append(Paragraph("• <b>Start Call</b>: Click the telephone icon in any 1-on-1 friend chat.", bullet_style))
    story.append(Paragraph("• <b>Ringing & Answering</b>: The recipient receives a real-time ringing modal and can accept with 1 tap.", bullet_style))
    story.append(Paragraph("• <b>Controls</b>: Mute your microphone, switch between earpiece/speakerphone, or hang up smoothly.", bullet_style))
    story.append(Spacer(1, 10))

    # Section 6: Groups, Archiving & Account Deletion
    story.append(Paragraph("6. Groups, Archiving & Permanent Account Deletion", h1_style))
    story.append(Paragraph("<b>6.1 Group Conversations:</b>", h2_style))
    story.append(Paragraph("Create groups with up to <b>200 friends</b>. Group creators maintain administrator rights to customize group name, avatar, and membership.", body_style))

    story.append(Paragraph("<b>6.2 Participant-Specific Archiving:</b>", h2_style))
    story.append(Paragraph("Archive any conversation to clean up your active inbox. Archiving is participant-specific and does not affect the other person's inbox.", body_style))

    story.append(Paragraph("<b>6.3 Master Irreversible Account Deletion:</b>", h2_style))
    story.append(Paragraph(
        "Under <b>Settings → Permanently Delete My Account</b>, users can permanently delete their account. "
        "After verifying a 6-digit OTP and typing the exact confirmation phrase <b>DELETE MY ACCOUNT PERMANENTLY</b>, "
        "all profile information, uploaded media, messages, call logs, sessions, and friendships are permanently "
        "erased with <b>Zero Personally Identifiable Information (PII)</b> retained (irrecoverable by the operator).",
        body_style
    ))

    # Build PDF with dynamic page numbering
    doc.build(story, canvasmaker=NumberedCanvas)
    print(f"✅ Generated PDF successfully: {filename}")

if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "docs/USER_GUIDE.pdf"
    build_pdf(out)
